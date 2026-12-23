import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  deleteCmsMedia,
  fetchCmsMedia,
  updateCmsMediaMeta,
  uploadCmsMedia,
} from '../lib/adminApi';
import { MAX_MEDIA_UPLOAD_BYTES, type CmsMediaItem } from '../shared/cmsBuilder';

export const AdminMediaLibrary: React.FC<{
  onSelect?: (item: CmsMediaItem) => void;
}> = ({ onSelect }) => {
  const { firebaseUser, notify } = useStore();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<CmsMediaItem[]>([]);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CmsMediaItem['category']>('all');
  const [uploadCategory, setUploadCategory] = useState<CmsMediaItem['category']>('banner');
  const [uploadAlt, setUploadAlt] = useState('');
  const [uploading, setUploading] = useState(false);
  const [replaceId, setReplaceId] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ item: CmsMediaItem; refs: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    fetchCmsMedia(firebaseUser)
      .then((res) => {
        if (active && res.ok) setItems(res.items);
        else if (active) notify(res.error || 'Could not load public images.', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (q && !item.fileName.toLowerCase().includes(q) && !item.altText.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, query, categoryFilter]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_MEDIA_UPLOAD_BYTES) {
      notify('Image must be 5 MB or smaller.', 'error');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });
      const res = await uploadCmsMedia(firebaseUser, {
        fileName: file.name,
        dataBase64: dataUrl,
        altText: uploadAlt.trim() || file.name.replace(/\.[^.]+$/, ''),
        category: uploadCategory,
        replaceId: replaceId || undefined,
      });
      if (!res.ok) {
        notify(res.error || 'Upload failed.', 'error');
        return;
      }
      if (res.items) setItems(res.items);
      setUploadAlt('');
      setReplaceId(null);
      notify(replaceId ? 'Image replaced across all references.' : 'Image uploaded to public Media Library.', 'success');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (item: CmsMediaItem, force = false) => {
    const res = await deleteCmsMedia(firebaseUser, item.id, force);
    if (!res.ok) {
      if (res.usageRefs && res.usageRefs.length > 0) {
        setDeleteConfirm({ item, refs: res.usageRefs });
        return;
      }
      notify(res.error || 'Could not delete image.', 'error');
      return;
    }
    if (res.items) setItems(res.items);
    setDeleteConfirm(null);
    notify('Image removed from the picker; existing product links are preserved.', 'success');
  };

  const handleUpdateAlt = async (id: string, altText: string) => {
    const res = await updateCmsMediaMeta(firebaseUser, id, { altText });
    if (res.ok && res.items) {
      setItems(res.items);
      notify('Alt text updated.', 'success');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-start gap-3">
          <ImageIcon className="mt-0.5 h-5 w-5 text-[#D4AF37]" />
          <div>
            <h2 className="font-editorial text-lg font-semibold">Public Media Library</h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              PNG, JPEG &amp; WebP images up to 5 MB (verified by file signature). Stored strictly separate from protected paid PDF files.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={uploadCategory}
            onChange={(e) => setUploadCategory(e.target.value as CmsMediaItem['category'])}
            className="min-h-[40px] border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 text-xs dark:border-white/20 dark:bg-[#0B132B]"
          >
            <option value="banner">Banner</option>
            <option value="logo">Logo / Icon</option>
            <option value="product_cover">Product Cover</option>
            <option value="general">General</option>
          </select>
          <input
            type="text"
            value={uploadAlt}
            onChange={(e) => setUploadAlt(e.target.value)}
            placeholder="Alt text for SEO"
            className="min-h-[40px] w-40 border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 text-xs dark:border-white/20 dark:bg-[#0B132B]"
          />
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => {
              setReplaceId(null);
              fileRef.current?.click();
            }}
            className="inline-flex min-h-[40px] items-center gap-2 bg-[#0B132B] px-4 text-xs font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
          </button>
        </div>
      </div>

      {/* Search & Category Filter */}
      <div className="flex flex-wrap gap-3 border border-[#0B132B]/10 bg-white p-3.5 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search filename or alt text..."
            className="min-h-[38px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] pl-9 pr-3 text-xs dark:border-white/15 dark:bg-[#0B132B]"
          />
        </div>
        {(['all', 'banner', 'logo', 'product_cover', 'general'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`min-h-[38px] border px-3 text-xs font-semibold capitalize ${
              categoryFilter === cat
                ? 'border-[#0B132B] bg-[#0B132B] text-white dark:border-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                : 'border-[#0B132B]/15 dark:border-white/15'
            }`}
          >
            {cat.replace('_', ' ')}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 border bg-white p-10 text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading Media Library...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="border border-dashed border-[#0B132B]/20 bg-white p-10 text-center text-xs text-[#64748B] dark:border-white/20 dark:bg-[#0E1833]">
          No public images uploaded yet. Upload your first banner, logo, or study cover above.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {filtered.map((item) => (
            <div key={item.id} className="flex flex-col border border-[#0B132B]/12 bg-white dark:border-white/12 dark:bg-[#0E1833]">
              <div className="aspect-video w-full overflow-hidden bg-[#ECEFF4] dark:bg-[#050A18]">
                <img src={item.url} alt={item.altText || item.fileName} loading="lazy" className="h-full w-full object-cover" />
              </div>
              <div className="flex-1 p-3 space-y-2 text-xs">
                <p className="truncate font-semibold">{item.fileName}</p>
                <p className="text-[11px] text-[#64748B]">
                  {item.category} · {Math.round(item.sizeBytes / 1024)} KB · {item.mimeType.replace('image/', '').toUpperCase()}
                </p>
                <input
                  type="text"
                  defaultValue={item.altText}
                  onBlur={(e) => {
                    if (e.target.value !== item.altText) handleUpdateAlt(item.id, e.target.value);
                  }}
                  placeholder="Alt text"
                  className="min-h-[30px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2 text-[11px] dark:border-white/15 dark:bg-[#0B132B]"
                />
                {item.usageRefs && item.usageRefs.length > 0 && (
                  <p className="text-[10px] font-semibold text-[#8C6D14] dark:text-[#D4AF37]">
                    Used in: {item.usageRefs.join(', ')}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 pt-1">
                  {onSelect ? (
                    <button
                      type="button"
                      onClick={() => onSelect(item)}
                      className="inline-flex min-h-[32px] flex-1 items-center justify-center gap-1 bg-[#0B132B] px-2 text-[11px] font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]"
                    >
                      <Check className="h-3 w-3" /> Select
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(item.url);
                        notify('Image URL copied.', 'success');
                      }}
                      className="text-[11px] font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                    >
                      Copy URL
                    </button>
                  )}
                  <button
                    type="button"
                    title="Replace image"
                    onClick={() => {
                      setReplaceId(item.id);
                      fileRef.current?.click();
                    }}
                    className="p-1.5 text-[#64748B] hover:text-[#D4AF37]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete image"
                    onClick={() => handleDelete(item, false)}
                    className="p-1.5 text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md border border-rose-500/40 bg-white p-6 space-y-4 dark:bg-[#0E1833]">
            <h3 className="font-editorial text-lg font-semibold">Image Currently in Use</h3>
            <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
              "{deleteConfirm.item.fileName}" is referenced in:
            </p>
            <ul className="list-disc pl-5 text-xs text-[#8C6D14] dark:text-[#F9D978]">
              {deleteConfirm.refs.map((r) => <li key={r}>{r}</li>)}
            </ul>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteConfirm(null)} className="min-h-[38px] border px-4 text-xs font-semibold">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDelete(deleteConfirm.item, true)}
                className="min-h-[38px] bg-rose-600 px-4 text-xs font-semibold text-white"
              >
                Delete Anyway
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
