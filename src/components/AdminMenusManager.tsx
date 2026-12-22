import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  GripVertical,
  ListTree,
  Loader2,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { fetchCmsMenus, saveCmsMenus } from '../lib/adminApi';
import {
  DEFAULT_CMS_MENUS,
  type CmsMenuItem,
  type CmsMenuLocation,
  type CmsMenusConfig,
} from '../shared/cmsBuilder';

export const AdminMenusManager: React.FC = () => {
  const { firebaseUser, notify } = useStore();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [menus, setMenus] = useState<CmsMenusConfig>(DEFAULT_CMS_MENUS);
  const [location, setLocation] = useState<CmsMenuLocation>('header');
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const [newLabel, setNewLabel] = useState('');
  const [newHref, setNewHref] = useState('/');
  const [newTab, setNewTab] = useState(false);

  useEffect(() => {
    let active = true;
    fetchCmsMenus(firebaseUser)
      .then((res) => {
        if (active && res.ok) setMenus(res.menus);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  const activeList = menus[location] || [];

  const updateList = (next: CmsMenuItem[]) => {
    setMenus((prev) => ({ ...prev, [location]: next }));
  };

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= activeList.length || from === to) return;
    const next = [...activeList];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    updateList(next);
  };

  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim() || !newHref.trim()) return;
    const item: CmsMenuItem = {
      id: `${location}-${Date.now().toString(36)}`,
      label: newLabel.trim(),
      href: newHref.trim(),
      openInNewTab: newTab,
      visible: true,
    };
    updateList([...activeList, item]);
    setNewLabel('');
    setNewHref('/');
    setNewTab(false);
  };

  const handleSave = async () => {
    setSaving(true);
    const res = await saveCmsMenus(firebaseUser, menus);
    setSaving(false);
    if (!res.ok) {
      notify(res.error || 'Could not save menus.', 'error');
      return;
    }
    if (res.menus) setMenus(res.menus);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('netdigital:menus-updated'));
    }
    notify('Navigation menus saved and synced live.', 'success');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 border border-[#0B132B]/10 bg-white p-10 text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Loading Navigation Menu Manager...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-start gap-3">
          <ListTree className="mt-0.5 h-5 w-5 text-[#D4AF37]" />
          <div>
            <h2 className="font-editorial text-lg font-semibold">Navigation Menu Manager</h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Reorder header, footer, and mobile links with drag-and-drop and dropdown support. Unsafe URL protocols are blocked automatically.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex min-h-[42px] items-center gap-2 bg-[#0B132B] px-5 text-xs font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          <span>Save All Menus</span>
        </button>
      </div>

      {/* Location tabs */}
      <div className="flex gap-2">
        {(['header', 'footer', 'mobile'] as CmsMenuLocation[]).map((loc) => (
          <button
            key={loc}
            type="button"
            onClick={() => setLocation(loc)}
            className={`min-h-[40px] border px-4 text-xs font-semibold capitalize ${
              location === loc
                ? 'border-[#0B132B] bg-[#0B132B] text-white dark:border-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                : 'border-[#0B132B]/15 bg-white dark:border-white/15 dark:bg-[#0E1833]'
            }`}
          >
            {loc} Menu ({menus[loc].length})
          </button>
        ))}
      </div>

      {/* Add Link Form */}
      <form onSubmit={addItem} className="grid grid-cols-1 gap-3 border border-[#0B132B]/10 bg-white p-4 sm:grid-cols-12 dark:border-white/10 dark:bg-[#0E1833]">
        <input
          type="text"
          required
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          placeholder="Link label (e.g. Exam Calendar)"
          className="sm:col-span-4 min-h-[40px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
        />
        <input
          type="text"
          required
          value={newHref}
          onChange={(e) => setNewHref(e.target.value)}
          placeholder="/custom-slug or https://..."
          className="sm:col-span-4 min-h-[40px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
        />
        <label className="sm:col-span-2 flex items-center gap-2 text-xs">
          <input type="checkbox" checked={newTab} onChange={(e) => setNewTab(e.target.checked)} className="accent-[#0B132B]" />
          <span>New tab</span>
        </label>
        <button type="submit" className="sm:col-span-2 inline-flex min-h-[40px] items-center justify-center gap-1.5 bg-[#0B132B] text-xs font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]">
          <Plus className="h-3.5 w-3.5" /> Add Link
        </button>
      </form>

      {/* Menu Items List */}
      <div className="space-y-2 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
        {activeList.map((item, idx) => (
          <div
            key={item.id}
            draggable
            onDragStart={() => setDragIdx(idx)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragIdx !== null && dragIdx !== idx) moveItem(dragIdx, idx);
              setDragIdx(null);
            }}
            className={`space-y-2 border border-[#0B132B]/12 bg-[#FAF9F6] p-3 text-xs dark:border-white/12 dark:bg-[#0B132B] ${!item.visible ? 'opacity-55' : ''}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <GripVertical className="h-4 w-4 text-[#94A3B8] cursor-grab" />
              <input
                type="text"
                value={item.label}
                onChange={(e) => {
                  const next = [...activeList];
                  next[idx] = { ...item, label: e.target.value };
                  updateList(next);
                }}
                className="min-h-[34px] w-40 border border-[#0B132B]/15 bg-white px-2.5 font-semibold dark:border-white/15 dark:bg-[#0E1833]"
              />
              <input
                type="text"
                value={item.href}
                onChange={(e) => {
                  const next = [...activeList];
                  next[idx] = { ...item, href: e.target.value };
                  updateList(next);
                }}
                className="min-h-[34px] flex-1 min-w-[160px] border border-[#0B132B]/15 bg-white px-2.5 font-mono dark:border-white/15 dark:bg-[#0E1833]"
              />
              <div className="flex items-center gap-1">
                <button type="button" title="Move up" onClick={() => moveItem(idx, idx - 1)} className="p-1.5 hover:text-[#D4AF37]"><ArrowUp className="h-3.5 w-3.5" /></button>
                <button type="button" title="Move down" onClick={() => moveItem(idx, idx + 1)} className="p-1.5 hover:text-[#D4AF37]"><ArrowDown className="h-3.5 w-3.5" /></button>
                <button
                  type="button"
                  title={item.visible ? 'Hide link' : 'Show link'}
                  onClick={() => {
                    const next = [...activeList];
                    next[idx] = { ...item, visible: !item.visible };
                    updateList(next);
                  }}
                  className="p-1.5 hover:text-[#D4AF37]"
                >
                  {item.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  title="Add dropdown link"
                  onClick={() => {
                    const next = [...activeList];
                    const children = [...(item.children || []), { id: `sub-${Date.now().toString(36)}`, label: 'Sub Link', href: '/products', visible: true }];
                    next[idx] = { ...item, children };
                    updateList(next);
                  }}
                  className="border border-[#0B132B]/15 px-2 py-1 text-[10px] font-semibold hover:border-[#D4AF37] dark:border-white/15"
                >
                  + Sub
                </button>
                <button
                  type="button"
                  title="Delete link"
                  onClick={() => updateList(activeList.filter((x) => x.id !== item.id))}
                  className="p-1.5 text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {item.children && item.children.length > 0 && (
              <div className="ml-6 space-y-1.5 border-l-2 border-[#D4AF37]/40 pl-3">
                {item.children.map((ch, cIdx) => (
                  <div key={ch.id} className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={ch.label}
                      onChange={(e) => {
                        const next = [...activeList];
                        const children = [...(item.children || [])];
                        children[cIdx] = { ...ch, label: e.target.value };
                        next[idx] = { ...item, children };
                        updateList(next);
                      }}
                      className="min-h-[30px] w-36 border border-[#0B132B]/15 bg-white px-2 text-[11px] dark:border-white/15 dark:bg-[#0E1833]"
                    />
                    <input
                      type="text"
                      value={ch.href}
                      onChange={(e) => {
                        const next = [...activeList];
                        const children = [...(item.children || [])];
                        children[cIdx] = { ...ch, href: e.target.value };
                        next[idx] = { ...item, children };
                        updateList(next);
                      }}
                      className="min-h-[30px] flex-1 border border-[#0B132B]/15 bg-white px-2 font-mono text-[11px] dark:border-white/15 dark:bg-[#0E1833]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...activeList];
                        next[idx] = { ...item, children: (item.children || []).filter((x) => x.id !== ch.id) };
                        updateList(next);
                      }}
                      className="text-rose-500 text-[11px]"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
