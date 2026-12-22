import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Monitor,
  Plus,
  Redo2,
  Rocket,
  RotateCcw,
  Save,
  Search,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  DEFAULT_SITE_CONFIG,
  applyAppearanceTokensToDocument,
  type BgVariant,
  type SiteConfig,
  type SiteRevisionRecord,
  type SiteSection,
  type SiteSectionItem,
} from '../shared/siteBuilder';
import {
  COMPONENT_CATALOG,
  createCmsBlock,
  type CmsComponentType,
  type CmsMediaItem,
  type CmsPublishHistoryRecord,
  type CmsWorkflowState,
} from '../shared/cmsBuilder';
import {
  fetchAdminSiteConfig,
  fetchCmsWorkflowState,
  publishSiteConfig,
  resetSiteToDefault,
  restoreSiteRevision,
  saveSiteDraft,
  verifySiteDraft,
} from '../lib/adminApi';
import { CmsSectionRenderer } from './CmsSectionRenderer';
import { AdminMediaLibrary } from './AdminMediaLibrary';

const ITEMS_SUPPORTED = new Set(['testimonials', 'statistics', 'faq_accordion', 'image_slider', 'exam_listings']);

export const AdminSiteBuilder: React.FC = () => {
  const { firebaseUser, session, notify, refreshSiteConfig } = useStore();
  const actorEmail = session?.email || firebaseUser?.email || 'bishudeb@netoday.in';

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'draft' | 'verify' | 'publish' | 'reset' | null>(null);
  const [config, setConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [revisions, setRevisions] = useState<SiteRevisionRecord[]>([]);
  const [history, setHistory] = useState<CmsPublishHistoryRecord[]>([]);
  const [workflow, setWorkflow] = useState<CmsWorkflowState>({ status: 'published', version: 1 });

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<SiteConfig[]>([]);
  const [redoStack, setRedoStack] = useState<SiteConfig[]>([]);
  const [deletedSections, setDeletedSections] = useState<SiteSection[]>([]);

  const [selectedId, setSelectedId] = useState<string>(DEFAULT_SITE_CONFIG.sections[0].id);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [leftTab, setLeftTab] = useState<'components' | 'outline'>('outline');
  const [rightTab, setRightTab] = useState<'content' | 'style'>('content');
  const [viewTab, setViewTab] = useState<'editor' | 'announcement' | 'revisions'>('editor');
  const [paletteQuery, setPaletteQuery] = useState('');

  const [dirty, setDirty] = useState(false);
  const [autosaveNote, setAutosaveNote] = useState('');
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [publishLabel, setPublishLabel] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([fetchAdminSiteConfig(firebaseUser), fetchCmsWorkflowState(firebaseUser)])
      .then(([cfgRes, wfRes]) => {
        if (!active) return;
        if (cfgRes.ok && (cfgRes.draft || cfgRes.published)) {
          const initial = cfgRes.draft || cfgRes.published || DEFAULT_SITE_CONFIG;
          setConfig(initial);
          setSelectedId(initial.sections[0]?.id || '');
          setRevisions(cfgRes.revisions || []);
        } else if (cfgRes.error) {
          notify(cfgRes.error, 'error');
        }
        if (wfRes.ok) {
          if (wfRes.workflow) setWorkflow(wfRes.workflow);
          setHistory(wfRes.history);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [firebaseUser, notify]);

  // Warn user on browser refresh/close with unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // Debounced autosave draft when dirty
  useEffect(() => {
    if (!dirty || loading) return;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(async () => {
      setAutosaveNote('Autosaving draft...');
      const res = await saveSiteDraft(firebaseUser, config, actorEmail);
      if (res.ok) {
        setAutosaveNote(`Draft autosaved at ${new Date().toLocaleTimeString()}`);
        setWorkflow((prev) => ({ ...prev, status: 'draft' }));
      } else {
        setAutosaveNote('Autosave paused');
      }
    }, 3500);
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, [config, dirty, loading, firebaseUser, actorEmail]);

  const mutateConfig = useCallback(
    (updater: (prev: SiteConfig) => SiteConfig) => {
      setConfig((prev) => {
        const next = updater(prev);
        setUndoStack((s) => [...s.slice(-24), prev]);
        setRedoStack([]);
        return next;
      });
      setDirty(true);
    },
    []
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, config]);
    setConfig(prev);
    setDirty(true);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, config]);
    setConfig(next);
    setDirty(true);
  };

  const selectedSection = config.sections.find((s) => s.id === selectedId) || config.sections[0] || null;

  const updateSection = (id: string, patch: Partial<SiteSection>) => {
    mutateConfig((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const updateSectionStyle = (id: string, patch: Partial<NonNullable<SiteSection['style']>>) => {
    mutateConfig((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === id ? { ...s, style: { ...(s.style || {}), ...patch } } : s
      ),
    }));
  };

  const addComponent = (type: CmsComponentType) => {
    const block = createCmsBlock(type) as unknown as SiteSection;
    mutateConfig((prev) => ({
      ...prev,
      sections: [...prev.sections, block],
    }));
    setSelectedId(block.id);
    setLeftTab('outline');
    notify(`Added "${block.label}" to draft.`, 'success');
  };

  const moveSection = (from: number, to: number) => {
    if (to < 0 || to >= config.sections.length || from === to) return;
    mutateConfig((prev) => {
      const next = [...prev.sections];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return { ...prev, sections: next };
    });
  };

  const duplicateSection = (id: string) => {
    const idx = config.sections.findIndex((s) => s.id === id);
    if (idx === -1) return;
    const src = config.sections[idx];
    const copy: SiteSection = {
      ...src,
      id: `${src.id}-copy-${Date.now().toString(36).slice(-4)}`,
      label: `${src.label} (Copy)`,
      items: src.items ? src.items.map((it) => ({ ...it, id: `${it.id}-${Date.now().toString(36).slice(-3)}` })) : undefined,
      style: src.style ? { ...src.style } : undefined,
    };
    mutateConfig((prev) => {
      const next = [...prev.sections];
      next.splice(idx + 1, 0, copy);
      return { ...prev, sections: next };
    });
    setSelectedId(copy.id);
  };

  const deleteSection = (id: string) => {
    if (config.sections.length <= 1) {
      notify('At least one section must remain on the homepage.', 'error');
      return;
    }
    const target = config.sections.find((s) => s.id === id);
    if (!target) return;
    setDeletedSections((prev) => [target, ...prev].slice(0, 10));
    mutateConfig((prev) => ({
      ...prev,
      sections: prev.sections.filter((s) => s.id !== id),
    }));
    if (selectedId === id) {
      const fallback = config.sections.find((s) => s.id !== id);
      setSelectedId(fallback?.id || '');
    }
    notify(`Removed "${target.label}". Use Restore to undo.`, 'info');
  };

  const restoreDeleted = (sec: SiteSection) => {
    setDeletedSections((prev) => prev.filter((s) => s.id !== sec.id));
    mutateConfig((prev) => ({
      ...prev,
      sections: [...prev.sections, sec],
    }));
    setSelectedId(sec.id);
  };

  const handleSaveDraft = async () => {
    setBusy('draft');
    const res = await saveSiteDraft(firebaseUser, config, actorEmail);
    setBusy(null);
    if (!res.ok) {
      notify(res.error || 'Could not save draft.', 'error');
      return;
    }
    setDirty(false);
    setWorkflow((w) => ({ ...w, status: 'draft' }));
    setAutosaveNote('Saved manually');
    notify('Website builder draft saved privately.', 'success');
  };

  const handleVerify = async () => {
    setBusy('verify');
    const res = await verifySiteDraft(firebaseUser, config, actorEmail);
    setBusy(null);
    if (!res.ok) {
      notify(res.error || 'Verification check failed.', 'error');
      return;
    }
    setDirty(false);
    if (res.workflow) setWorkflow(res.workflow);
    const wf = await fetchCmsWorkflowState(firebaseUser);
    if (wf.ok) setHistory(wf.history);
    notify('Draft verified! You can now publish it live.', 'success');
  };

  const handlePublish = async () => {
    setBusy('publish');
    const label = publishLabel.trim() || `Published ${new Date().toLocaleString()}`;
    const res = await publishSiteConfig(firebaseUser, config, label, actorEmail);
    setBusy(null);
    setPublishModalOpen(false);
    if (!res.ok) {
      notify(res.error || 'Publish failed.', 'error');
      return;
    }
    if (res.published) {
      setConfig(res.published);
      applyAppearanceTokensToDocument(res.published.appearance);
    }
    if (res.revisions) setRevisions(res.revisions);
    setPublishLabel('');
    setDirty(false);
    setWorkflow((w) => ({ ...w, status: 'published' }));
    await refreshSiteConfig();
    const wf = await fetchCmsWorkflowState(firebaseUser);
    if (wf.ok) setHistory(wf.history);
    notify('Published live to the storefront!', 'success');
  };

  const handleRestoreRevision = async (revId: string) => {
    setBusy('publish');
    const res = await restoreSiteRevision(firebaseUser, revId, actorEmail);
    setBusy(null);
    if (!res.ok) {
      notify(res.error || 'Could not restore revision.', 'error');
      return;
    }
    if (res.published) {
      setConfig(res.published);
      setSelectedId(res.published.sections[0]?.id || '');
      applyAppearanceTokensToDocument(res.published.appearance);
    }
    if (res.revisions) setRevisions(res.revisions);
    setDirty(false);
    await refreshSiteConfig();
    notify('Previous revision restored and published live.', 'success');
  };

  const handleResetDefault = async () => {
    setBusy('reset');
    const res = await resetSiteToDefault(firebaseUser, actorEmail);
    setBusy(null);
    setResetModalOpen(false);
    if (!res.ok) {
      notify(res.error || 'Reset failed.', 'error');
      return;
    }
    if (res.published) {
      setConfig(res.published);
      setSelectedId(res.published.sections[0]?.id || '');
      applyAppearanceTokensToDocument(res.published.appearance);
    }
    if (res.revisions) setRevisions(res.revisions);
    setDirty(false);
    await refreshSiteConfig();
    notify('Restored original NETDigital default design.', 'success');
  };

  const filteredPalette = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return COMPONENT_CATALOG;
    return COMPONENT_CATALOG.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
  }, [paletteQuery]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 border border-[#0B132B]/10 bg-white p-12 text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading Visual Website Editor...</span>
      </div>
    );
  }

  const previewWidthClass =
    previewDevice === 'mobile'
      ? 'max-w-[390px] mx-auto border-x border-[#0B132B]/15'
      : previewDevice === 'tablet'
      ? 'max-w-[768px] mx-auto border-x border-[#0B132B]/15'
      : 'w-full';

  return (
    <div className="space-y-4">
      {/* Top Editor Command Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/12 bg-white p-3.5 dark:border-white/12 dark:bg-[#0E1833]">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
              workflow.status === 'published' && !dirty
                ? 'border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400'
                : workflow.status === 'verified' && !dirty
                ? 'border-sky-600/30 bg-sky-600/10 text-sky-700 dark:text-sky-400'
                : 'border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#8C6D14] dark:text-[#F9D978]'
            }`}
          >
            {dirty ? 'Unsaved Draft' : workflow.status}
          </span>
          <span className="text-[11px] font-mono text-[#64748B]">rev {config.revision}</span>
          {autosaveNote && <span className="hidden sm:inline text-[11px] text-[#64748B]">{autosaveNote}</span>}

          <div className="ml-1 flex border border-[#0B132B]/15 dark:border-white/15">
            {(['editor', 'announcement', 'revisions'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setViewTab(t)}
                className={`px-2.5 py-1.5 text-[11px] font-semibold capitalize ${
                  viewTab === t
                    ? 'bg-[#0B132B] text-white dark:bg-[#D4AF37] dark:text-[#0B132B]'
                    : 'text-[#64748B] hover:text-[#0B132B] dark:hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Undo / Redo */}
          <button
            type="button"
            title="Undo"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="flex h-9 w-9 items-center justify-center border border-[#0B132B]/15 disabled:opacity-35 dark:border-white/15"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Redo"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="flex h-9 w-9 items-center justify-center border border-[#0B132B]/15 disabled:opacity-35 dark:border-white/15"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          {/* Device Preview */}
          <div className="hidden sm:flex border border-[#0B132B]/15 dark:border-white/15">
            {(
              [
                { id: 'desktop', icon: Monitor },
                { id: 'tablet', icon: Tablet },
                { id: 'mobile', icon: Smartphone },
              ] as const
            ).map(({ id, icon: Icon }) => (
              <button
                key={id}
                type="button"
                title={`${id} preview`}
                onClick={() => setPreviewDevice(id)}
                className={`flex h-9 w-9 items-center justify-center ${
                  previewDevice === id ? 'bg-[#0B132B] text-[#D4AF37]' : 'text-[#64748B]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setResetModalOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1 border border-[#0B132B]/20 px-2.5 text-[11px] font-semibold hover:border-rose-500 dark:border-white/20"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Reset</span>
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleSaveDraft}
            className="inline-flex min-h-[36px] items-center gap-1 border border-[#0B132B]/25 px-3 text-[11px] font-semibold hover:border-[#D4AF37] disabled:opacity-50 dark:border-white/25"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save Draft</span>
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleVerify}
            className="inline-flex min-h-[36px] items-center gap-1 border border-sky-600/40 bg-sky-600/10 px-3 text-[11px] font-semibold text-sky-700 hover:bg-sky-600/20 disabled:opacity-50 dark:text-sky-400"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Verify</span>
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => setPublishModalOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1.5 bg-[#0B132B] px-3.5 text-[11px] font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-50 dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            <Rocket className="h-3.5 w-3.5" />
            <span>Publish</span>
          </button>
        </div>
      </div>

      {/* VIEW 1: THREE-PANEL VISUAL EDITOR */}
      {viewTab === 'editor' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* LEFT PANEL: Palette & Outline */}
          <div className="xl:col-span-3 flex flex-col border border-[#0B132B]/12 bg-white dark:border-white/12 dark:bg-[#0E1833] max-h-[760px]">
            <div className="flex border-b border-[#0B132B]/10 dark:border-white/10">
              <button
                type="button"
                onClick={() => setLeftTab('outline')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold ${
                  leftTab === 'outline'
                    ? 'border-b-2 border-[#D4AF37] text-[#0B132B] dark:text-[#FAF9F6]'
                    : 'text-[#64748B]'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Outline ({config.sections.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('components')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold ${
                  leftTab === 'components'
                    ? 'border-b-2 border-[#D4AF37] text-[#0B132B] dark:text-[#FAF9F6]'
                    : 'text-[#64748B]'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Components (24)</span>
              </button>
            </div>

            {leftTab === 'outline' ? (
              <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 subtle-scroll">
                {config.sections.map((sec, idx) => {
                  const isSel = selectedSection?.id === sec.id;
                  return (
                    <div
                      key={sec.id}
                      draggable
                      onDragStart={() => setDragIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIdx !== null && dragIdx !== idx) moveSection(dragIdx, idx);
                        setDragIdx(null);
                      }}
                      onClick={() => setSelectedId(sec.id)}
                      className={`group flex items-center gap-1.5 border px-2 py-2 text-xs cursor-pointer transition-colors ${
                        isSel
                          ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#0B132B] dark:text-[#FAF9F6]'
                          : 'border-[#0B132B]/10 hover:border-[#D4AF37]/50 dark:border-white/10'
                      } ${!sec.enabled ? 'opacity-55' : ''}`}
                    >
                      <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{sec.label}</p>
                        <p className="truncate text-[10px] text-[#64748B]">{sec.type}</p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button type="button" title="Move up" onClick={(e) => { e.stopPropagation(); moveSection(idx, idx - 1); }} className="p-1 hover:text-[#D4AF37]"><ArrowUp className="h-3 w-3" /></button>
                        <button type="button" title="Move down" onClick={(e) => { e.stopPropagation(); moveSection(idx, idx + 1); }} className="p-1 hover:text-[#D4AF37]"><ArrowDown className="h-3 w-3" /></button>
                        <button type="button" title={sec.enabled ? 'Hide' : 'Show'} onClick={(e) => { e.stopPropagation(); updateSection(sec.id, { enabled: !sec.enabled }); }} className="p-1 hover:text-[#D4AF37]">
                          {sec.enabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                        </button>
                        <button type="button" title="Duplicate" onClick={(e) => { e.stopPropagation(); duplicateSection(sec.id); }} className="p-1 hover:text-[#D4AF37]"><Copy className="h-3 w-3" /></button>
                        <button type="button" title="Delete" onClick={(e) => { e.stopPropagation(); deleteSection(sec.id); }} className="p-1 hover:text-rose-500"><Trash2 className="h-3 w-3" /></button>
                      </div>
                    </div>
                  );
                })}

                {deletedSections.length > 0 && (
                  <div className="mt-4 border-t border-[#0B132B]/10 pt-3 space-y-1.5 dark:border-white/10">
                    <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Recently Deleted (Restore)
                    </p>
                    {deletedSections.map((sec) => (
                      <div key={sec.id} className="flex items-center justify-between border border-dashed border-[#0B132B]/20 px-2.5 py-1.5 text-[11px] dark:border-white/20">
                        <span className="truncate">{sec.label}</span>
                        <button type="button" onClick={() => restoreDeleted(sec)} className="font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]">
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="p-2.5 border-b border-[#0B132B]/10 dark:border-white/10 relative">
                  <Search className="pointer-events-none absolute left-5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
                  <input
                    type="search"
                    value={paletteQuery}
                    onChange={(e) => setPaletteQuery(e.target.value)}
                    placeholder="Filter 24 components..."
                    className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] pl-8 pr-2 text-xs dark:border-white/15 dark:bg-[#0B132B]"
                  />
                </div>
                <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 subtle-scroll">
                  {filteredPalette.map((entry) => (
                    <button
                      key={entry.type}
                      type="button"
                      onClick={() => addComponent(entry.type)}
                      className="w-full border border-[#0B132B]/10 bg-[#FAF9F6] p-2.5 text-left transition-colors hover:border-[#D4AF37] dark:border-white/10 dark:bg-[#0B132B]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">{entry.label}</span>
                        <span className="text-[9px] uppercase tracking-wider text-[#8C6D14] dark:text-[#D4AF37]">
                          {entry.group}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-[#64748B]">{entry.description}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* CENTRE PANEL: Real-Time Preview Canvas */}
          <div className="xl:col-span-6 border border-[#0B132B]/12 bg-[#ECEFF4] p-3 overflow-y-auto max-h-[760px] dark:border-white/12 dark:bg-[#050A18]">
            <div className={`bg-white shadow-sm transition-all duration-200 dark:bg-[#0B132B] ${previewWidthClass}`}>
              {config.sections.map((sec) => {
                const isSel = selectedSection?.id === sec.id;
                return (
                  <div
                    key={sec.id}
                    onClick={() => setSelectedId(sec.id)}
                    className={`relative cursor-pointer transition-all ${
                      isSel ? 'ring-2 ring-inset ring-[#D4AF37]' : 'hover:ring-1 hover:ring-inset hover:ring-[#D4AF37]/50'
                    } ${!sec.enabled ? 'opacity-40 grayscale' : ''}`}
                  >
                    <div className="pointer-events-none absolute right-2 top-2 z-20 flex items-center gap-1 bg-[#0B132B]/85 px-2 py-0.5 text-[10px] font-semibold text-[#F9D978]">
                      <span>{sec.label}</span>
                      {!sec.enabled && <span>(Hidden)</span>}
                    </div>
                    <CmsSectionRenderer section={sec} previewDevice={previewDevice} />
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT PANEL: Component Properties Inspector */}
          <div className="xl:col-span-3 flex flex-col border border-[#0B132B]/12 bg-white dark:border-white/12 dark:bg-[#0E1833] max-h-[760px]">
            <div className="flex border-b border-[#0B132B]/10 dark:border-white/10">
              {(['content', 'style'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setRightTab(tab)}
                  className={`flex-1 py-2.5 text-xs font-semibold capitalize ${
                    rightTab === tab
                      ? 'border-b-2 border-[#D4AF37] text-[#0B132B] dark:text-[#FAF9F6]'
                      : 'text-[#64748B]'
                  }`}
                >
                  {tab === 'style' ? 'Style & Layout' : 'Content'}
                </button>
              ))}
            </div>

            {!selectedSection ? (
              <div className="p-6 text-center text-xs text-[#64748B]">Select a section to customize.</div>
            ) : rightTab === 'content' ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs subtle-scroll">
                <div>
                  <label className="mb-1 block font-medium text-[#64748B]">Section Label</label>
                  <input
                    type="text"
                    value={selectedSection.label}
                    onChange={(e) => updateSection(selectedSection.id, { label: e.target.value })}
                    className="min-h-[36px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2.5 dark:border-white/15 dark:bg-[#0B132B]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#64748B]">Badge / Eyebrow</label>
                  <input
                    type="text"
                    value={selectedSection.badgeText || ''}
                    onChange={(e) => updateSection(selectedSection.id, { badgeText: e.target.value })}
                    className="min-h-[36px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2.5 dark:border-white/15 dark:bg-[#0B132B]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#64748B]">Heading</label>
                  <textarea
                    rows={2}
                    value={selectedSection.title}
                    onChange={(e) => updateSection(selectedSection.id, { title: e.target.value })}
                    className="w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2.5 py-2 dark:border-white/15 dark:bg-[#0B132B]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#64748B]">Subtitle / Copy</label>
                  <textarea
                    rows={3}
                    value={selectedSection.subtitle}
                    onChange={(e) => updateSection(selectedSection.id, { subtitle: e.target.value })}
                    className="w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2.5 py-2 dark:border-white/15 dark:bg-[#0B132B]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-medium text-[#64748B]">CTA Text</label>
                    <input
                      type="text"
                      value={selectedSection.ctaLabel || ''}
                      onChange={(e) => updateSection(selectedSection.id, { ctaLabel: e.target.value })}
                      className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2 dark:border-white/15 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-[#64748B]">CTA Link</label>
                    <input
                      type="text"
                      value={selectedSection.ctaHref || ''}
                      onChange={(e) => updateSection(selectedSection.id, { ctaHref: e.target.value })}
                      placeholder="/products"
                      className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2 dark:border-white/15 dark:bg-[#0B132B]"
                    />
                  </div>
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="font-medium text-[#64748B]">Image URL</label>
                    <button
                      type="button"
                      onClick={() => setMediaPickerOpen(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                    >
                      <ImageIcon className="h-3 w-3" />
                      <span>Media Library</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={selectedSection.imageUrl || ''}
                    onChange={(e) => updateSection(selectedSection.id, { imageUrl: e.target.value })}
                    placeholder="/api/media/... or https://..."
                    className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2.5 dark:border-white/15 dark:bg-[#0B132B]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#64748B]">Image Alt Text</label>
                  <input
                    type="text"
                    value={selectedSection.altText || ''}
                    onChange={(e) => updateSection(selectedSection.id, { altText: e.target.value })}
                    className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2.5 dark:border-white/15 dark:bg-[#0B132B]"
                  />
                </div>
                {selectedSection.type === 'video_embed' && (
                  <div>
                    <label className="mb-1 block font-medium text-[#64748B]">YouTube / Vimeo HTTPS URL</label>
                    <input
                      type="url"
                      value={selectedSection.videoUrl || ''}
                      onChange={(e) => updateSection(selectedSection.id, { videoUrl: e.target.value })}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2.5 dark:border-white/15 dark:bg-[#0B132B]"
                    />
                  </div>
                )}
                {selectedSection.type === 'countdown_timer' && (
                  <div>
                    <label className="mb-1 block font-medium text-[#64748B]">Countdown Target Date</label>
                    <input
                      type="datetime-local"
                      value={selectedSection.targetDate?.slice(0, 16) || ''}
                      onChange={(e) => updateSection(selectedSection.id, { targetDate: e.target.value })}
                      className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2.5 dark:border-white/15 dark:bg-[#0B132B]"
                    />
                  </div>
                )}

                {ITEMS_SUPPORTED.has(selectedSection.type) && (
                  <div className="border-t border-[#0B132B]/10 pt-3 space-y-2 dark:border-white/10">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">Cards / Items</span>
                      <button
                        type="button"
                        onClick={() => {
                          const nextItem: SiteSectionItem = {
                            id: `it-${Date.now().toString(36)}`,
                            title: 'New Item',
                            body: 'Describe this item briefly.',
                            meta: '',
                          };
                          updateSection(selectedSection.id, {
                            items: [...(selectedSection.items || []), nextItem],
                          });
                        }}
                        className="text-[11px] font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                      >
                        + Add Item
                      </button>
                    </div>
                    {(selectedSection.items || []).map((it, idx) => (
                      <div key={it.id} className="space-y-1.5 border border-[#0B132B]/10 bg-[#FAF9F6] p-2 dark:border-white/10 dark:bg-[#0B132B]">
                        <div className="flex items-center justify-between gap-1">
                          <input
                            type="text"
                            value={it.title}
                            onChange={(e) => {
                              const items = [...(selectedSection.items || [])];
                              items[idx] = { ...it, title: e.target.value };
                              updateSection(selectedSection.id, { items });
                            }}
                            className="flex-1 bg-transparent text-xs font-semibold focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateSection(selectedSection.id, {
                                items: (selectedSection.items || []).filter((x) => x.id !== it.id),
                              })
                            }
                            className="text-rose-500"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={it.body}
                          onChange={(e) => {
                            const items = [...(selectedSection.items || [])];
                            items[idx] = { ...it, body: e.target.value };
                            updateSection(selectedSection.id, { items });
                          }}
                          className="w-full border border-[#0B132B]/10 bg-white px-2 py-1 text-[11px] dark:border-white/10 dark:bg-[#0E1833]"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs subtle-scroll">
                <div>
                  <label className="mb-1 block font-medium text-[#64748B]">Surface Theme</label>
                  <select
                    value={selectedSection.bgVariant}
                    onChange={(e) => updateSection(selectedSection.id, { bgVariant: e.target.value as BgVariant })}
                    className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2 dark:border-white/15 dark:bg-[#0B132B]"
                  >
                    <option value="navy">Midnight Navy</option>
                    <option value="white">Clean White</option>
                    <option value="ivory">Warm Ivory</option>
                    <option value="gold">Luxury Gold</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-[#64748B]">Custom BG</label>
                    <input
                      type="color"
                      value={selectedSection.style?.bgColor || '#071426'}
                      onChange={(e) => updateSectionStyle(selectedSection.id, { bgColor: e.target.value })}
                      className="h-8 w-full border border-[#0B132B]/15 cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-[#64748B]">Text Color</label>
                    <input
                      type="color"
                      value={selectedSection.style?.textColor || '#101828'}
                      onChange={(e) => updateSectionStyle(selectedSection.id, { textColor: e.target.value })}
                      className="h-8 w-full border border-[#0B132B]/15 cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-medium text-[#64748B]">Border</label>
                    <input
                      type="color"
                      value={selectedSection.style?.borderColor || '#E8B73E'}
                      onChange={(e) => updateSectionStyle(selectedSection.id, { borderColor: e.target.value })}
                      className="h-8 w-full border border-[#0B132B]/15 cursor-pointer"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateSectionStyle(selectedSection.id, { bgColor: undefined, textColor: undefined, borderColor: undefined })
                  }
                  className="text-[11px] font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                >
                  Clear custom color overrides
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-medium text-[#64748B]">Font Size</label>
                    <select
                      value={selectedSection.style?.fontSize || 'base'}
                      onChange={(e) => updateSectionStyle(selectedSection.id, { fontSize: e.target.value as 'sm' | 'base' | 'lg' | 'xl' | '2xl' })}
                      className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2 dark:border-white/15 dark:bg-[#0B132B]"
                    >
                      <option value="sm">Small</option>
                      <option value="base">Base</option>
                      <option value="lg">Large</option>
                      <option value="xl">XL</option>
                      <option value="2xl">2XL</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-[#64748B]">Text Align</label>
                    <select
                      value={selectedSection.style?.textAlign || 'left'}
                      onChange={(e) => updateSectionStyle(selectedSection.id, { textAlign: e.target.value as 'left' | 'center' | 'right' })}
                      className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2 dark:border-white/15 dark:bg-[#0B132B]"
                    >
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-[#64748B]">Padding Y</label>
                    <select
                      value={selectedSection.style?.paddingY || 'md'}
                      onChange={(e) => updateSectionStyle(selectedSection.id, { paddingY: e.target.value as 'none' | 'sm' | 'md' | 'lg' | 'xl' })}
                      className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2 dark:border-white/15 dark:bg-[#0B132B]"
                    >
                      <option value="none">None</option>
                      <option value="sm">Compact</option>
                      <option value="md">Balanced</option>
                      <option value="lg">Spacious</option>
                      <option value="xl">XL</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-[#64748B]">Container Width</label>
                    <select
                      value={selectedSection.style?.containerWidth || 'standard'}
                      onChange={(e) => updateSectionStyle(selectedSection.id, { containerWidth: e.target.value as 'narrow' | 'standard' | 'wide' | 'full' })}
                      className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2 dark:border-white/15 dark:bg-[#0B132B]"
                    >
                      <option value="narrow">Narrow</option>
                      <option value="standard">Standard</option>
                      <option value="wide">Wide</option>
                      <option value="full">Full Width</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-[#64748B]">Border Radius</label>
                    <select
                      value={selectedSection.style?.borderRadius || 'md'}
                      onChange={(e) => updateSectionStyle(selectedSection.id, { borderRadius: e.target.value as 'none' | 'sm' | 'md' | 'lg' | 'xl' })}
                      className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2 dark:border-white/15 dark:bg-[#0B132B]"
                    >
                      <option value="none">Sharp</option>
                      <option value="sm">Subtle</option>
                      <option value="md">Medium</option>
                      <option value="lg">Large</option>
                      <option value="xl">Soft</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-[#64748B]">Grid Columns</label>
                    <select
                      value={selectedSection.desktopCols}
                      onChange={(e) => updateSection(selectedSection.id, { desktopCols: Number(e.target.value) as 1 | 2 | 3 | 4 })}
                      className="min-h-[34px] w-full border border-[#0B132B]/15 bg-[#FAF9F6] px-2 dark:border-white/15 dark:bg-[#0B132B]"
                    >
                      <option value={1}>1 Col</option>
                      <option value={2}>2 Cols</option>
                      <option value={3}>3 Cols</option>
                      <option value={4}>4 Cols</option>
                    </select>
                  </div>
                </div>

                <div className="border-t border-[#0B132B]/10 pt-3 space-y-2 dark:border-white/10">
                  <p className="font-semibold">Device Visibility</p>
                  {(
                    [
                      { key: 'visibleDesktop', label: 'Visible on Desktop' },
                      { key: 'visibleTablet', label: 'Visible on Tablet' },
                      { key: 'visibleMobile', label: 'Visible on Mobile' },
                    ] as const
                  ).map((row) => (
                    <label key={row.key} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedSection.style?.[row.key] !== false}
                        onChange={(e) => updateSectionStyle(selectedSection.id, { [row.key]: e.target.checked })}
                        className="accent-[#0B132B] dark:accent-[#D4AF37]"
                      />
                      <span>{row.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: ANNOUNCEMENT & POPUP */}
      {viewTab === 'announcement' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 border border-[#0B132B]/12 bg-white p-6 dark:border-white/12 dark:bg-[#0E1833]">
          <div className="space-y-4">
            <h3 className="font-editorial text-lg font-semibold">Top Announcement Bar</h3>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={config.announcement.enabled}
                onChange={(e) => mutateConfig((p) => ({ ...p, announcement: { ...p.announcement, enabled: e.target.checked } }))}
                className="accent-[#0B132B] dark:accent-[#D4AF37]"
              />
              Show Announcement Bar
            </label>
            <input
              type="text"
              value={config.announcement.text}
              onChange={(e) => mutateConfig((p) => ({ ...p, announcement: { ...p.announcement, text: e.target.value } }))}
              className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
            <input
              type="text"
              value={config.announcement.href}
              onChange={(e) => mutateConfig((p) => ({ ...p, announcement: { ...p.announcement, href: e.target.value } }))}
              placeholder="/mock-tests"
              className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div className="space-y-4">
            <h3 className="font-editorial text-lg font-semibold">Promotional Popup</h3>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={config.popup.enabled}
                onChange={(e) => mutateConfig((p) => ({ ...p, popup: { ...p.popup, enabled: e.target.checked } }))}
                className="accent-[#0B132B] dark:accent-[#D4AF37]"
              />
              Enable Storefront Popup
            </label>
            <input
              type="text"
              value={config.popup.title}
              onChange={(e) => mutateConfig((p) => ({ ...p, popup: { ...p.popup, title: e.target.value } }))}
              className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
            <textarea
              rows={2}
              value={config.popup.message}
              onChange={(e) => mutateConfig((p) => ({ ...p, popup: { ...p.popup, message: e.target.value } }))}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
        </div>
      )}

      {/* VIEW 3: REVISIONS & PUBLISH HISTORY */}
      {viewTab === 'revisions' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="border border-[#0B132B]/12 bg-white dark:border-white/12 dark:bg-[#0E1833]">
            <div className="flex items-center gap-2 border-b border-[#0B132B]/10 px-5 py-3.5 dark:border-white/10">
              <History className="h-4 w-4 text-[#D4AF37]" />
              <h3 className="text-sm font-semibold">Published Revisions (Rollback)</h3>
            </div>
            <div className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
              {revisions.map((rev) => (
                <div key={rev.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                  <div>
                    <p className="font-semibold">Rev {rev.revision}: {rev.label}</p>
                    <p className="text-[11px] text-[#64748B]">{rev.createdBy} · {new Date(rev.createdAt).toLocaleString()}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => handleRestoreRevision(rev.id)}
                    className="border border-[#0B132B]/20 px-3 py-1.5 font-semibold hover:border-[#D4AF37] dark:border-white/20"
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="border border-[#0B132B]/12 bg-white dark:border-white/12 dark:bg-[#0E1833]">
            <div className="border-b border-[#0B132B]/10 px-5 py-3.5 dark:border-white/10">
              <h3 className="text-sm font-semibold">Workflow & Publish History</h3>
            </div>
            <div className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
              {history.length === 0 ? (
                <p className="p-5 text-xs text-[#64748B]">No publish workflow events yet.</p>
              ) : (
                history.map((h) => (
                  <div key={h.id} className="px-5 py-3 text-xs">
                    <span className="font-semibold uppercase text-[#8C6D14] dark:text-[#D4AF37]">{h.action}</span>{' '}
                    <span className="font-mono">rev {h.revision}</span> — {h.label}
                    <p className="text-[11px] text-[#64748B]">{h.actorEmail} · {new Date(h.createdAt).toLocaleString()}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* PUBLISH CONFIRMATION MODAL */}
      {publishModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md border border-[#D4AF37]/40 bg-white p-6 space-y-4 dark:bg-[#0E1833]">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-xl font-semibold">Publish Live Changes</h3>
              <button type="button" onClick={() => setPublishModalOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
              Publishing pushes your draft immediately to the live storefront and creates a restorable revision snapshot.
            </p>
            <input
              type="text"
              value={publishLabel}
              onChange={(e) => setPublishLabel(e.target.value)}
              placeholder="Revision label (e.g. Updated Tripura GK Hero)"
              className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPublishModalOpen(false)} className="min-h-[40px] border px-4 text-xs font-semibold">Cancel</button>
              <button
                type="button"
                disabled={busy === 'publish'}
                onClick={handlePublish}
                className="min-h-[40px] bg-[#0B132B] px-5 text-xs font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B]"
              >
                {busy === 'publish' ? 'Publishing...' : 'Confirm & Publish'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RESET CONFIRMATION MODAL */}
      {resetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md border border-rose-500/40 bg-white p-6 space-y-4 dark:bg-[#0E1833]">
            <h3 className="font-editorial text-xl font-semibold">Reset to Original Design?</h3>
            <p className="text-xs text-[#64748B] dark:text-[#CBD5E1]">
              This restores the default NETDigital navy, gold, and ivory theme and sections. Your previous published revision remains recoverable in History.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResetModalOpen(false)} className="min-h-[40px] border px-4 text-xs font-semibold">Cancel</button>
              <button
                type="button"
                disabled={busy === 'reset'}
                onClick={handleResetDefault}
                className="min-h-[40px] bg-rose-600 px-5 text-xs font-semibold text-white"
              >
                {busy === 'reset' ? 'Resetting...' : 'Reset Design'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MEDIA PICKER MODAL */}
      {mediaPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[85vh] w-full max-w-4xl overflow-y-auto border border-[#D4AF37]/40 bg-[#FAF9F6] p-5 dark:bg-[#070D1F]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-editorial text-lg font-semibold">Select Image from Media Library</h3>
              <button type="button" onClick={() => setMediaPickerOpen(false)} className="p-1"><X className="h-5 w-5" /></button>
            </div>
            <AdminMediaLibrary
              onSelect={(item: CmsMediaItem) => {
                if (selectedSection) {
                  updateSection(selectedSection.id, { imageUrl: item.url, altText: item.altText });
                }
                setMediaPickerOpen(false);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
