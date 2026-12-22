import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  History,
  Loader2,
  Monitor,
  Plus,
  Rocket,
  RotateCcw,
  Save,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  DEFAULT_SITE_CONFIG,
  type BgVariant,
  type SectionType,
  type SiteConfig,
  type SiteRevisionRecord,
  type SiteSection,
  type SiteSectionItem,
} from '../shared/siteBuilder';
import {
  fetchAdminSiteConfig,
  publishSiteConfig,
  restoreSiteRevision,
  saveSiteDraft,
} from '../lib/adminApi';

const BG_PREVIEW_CLASS: Record<BgVariant, string> = {
  navy: 'bg-[#071426] text-[#FAF9F6] border-[#E8B73E]/30',
  white: 'bg-white text-[#0B132B] border-[#0B132B]/15',
  ivory: 'bg-[#FAF9F6] text-[#0B132B] border-[#0B132B]/15',
  gold: 'bg-[#FEF3C7] text-[#0B132B] border-[#D4AF37]/50',
};

const NEW_SECTION_TEMPLATES: { type: SectionType; label: string; defaultTitle: string }[] = [
  {
    type: 'promo_banner',
    label: 'Promotional Banner',
    defaultTitle: 'Limited-Time Exam Preparation Bundle',
  },
  {
    type: 'testimonials',
    label: 'Student Testimonials',
    defaultTitle: 'What Successful Aspirants Say',
  },
  {
    type: 'custom_callout',
    label: 'Editorial Callout Block',
    defaultTitle: 'Focused Guidance for Tripura & NE Exams',
  },
];

export const AdminSiteBuilder: React.FC = () => {
  const { firebaseUser, session, notify, refreshSiteConfig } = useStore();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [config, setConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [revisions, setRevisions] = useState<SiteRevisionRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>(DEFAULT_SITE_CONFIG.sections[0].id);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [publishLabel, setPublishLabel] = useState('');
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'sections' | 'announcement' | 'revisions'>('sections');

  const actorEmail = session?.email || firebaseUser?.email || 'bishudeb@netoday.in';

  useEffect(() => {
    let mounted = true;
    (async () => {
      const res = await fetchAdminSiteConfig(firebaseUser);
      if (!mounted) return;
      if (res.ok && (res.draft || res.published)) {
        const next = res.draft || res.published || DEFAULT_SITE_CONFIG;
        setConfig(next);
        setSelectedId(next.sections[0]?.id || '');
        setRevisions(res.revisions || []);
      } else if (res.error) {
        notify(res.error, 'error');
      }
      setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [firebaseUser, notify]);

  const selectedSection = config.sections.find((s) => s.id === selectedId) || config.sections[0] || null;

  const updateSection = (id: string, patch: Partial<SiteSection>) => {
    setConfig((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const moveSection = (from: number, to: number) => {
    if (to < 0 || to >= config.sections.length || from === to) return;
    setConfig((prev) => {
      const next = [...prev.sections];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return { ...prev, sections: next };
    });
  };

  const addSection = (type: SectionType) => {
    const tpl = NEW_SECTION_TEMPLATES.find((t) => t.type === type) || NEW_SECTION_TEMPLATES[0];
    const id = `sec-${type}-${Date.now().toString(36)}`;
    const defaultItems: SiteSectionItem[] | undefined =
      type === 'testimonials'
        ? [
            {
              id: `item-${Date.now()}-1`,
              title: 'Ananya Debbarma',
              meta: 'Selected · JRBT Group C',
              body: 'The structured Tripura GK notes and timed mock tests helped me finish revision twice before the exam.',
            },
            {
              id: `item-${Date.now()}-2`,
              title: 'Rakesh Das',
              meta: 'Aspirant · TPSC Combined',
              body: 'Instant PDF delivery and mobile-friendly layouts made daily commuting study effortless.',
            },
          ]
        : undefined;

    const section: SiteSection = {
      id,
      type,
      label: tpl.label,
      enabled: true,
      badgeText: type === 'promo_banner' ? 'Special Offer' : type === 'testimonials' ? 'Verified Readers' : 'Highlight',
      title: tpl.defaultTitle,
      subtitle: 'Edit this subtitle to tailor the message for your aspirants.',
      ctaLabel: type === 'testimonials' ? '' : 'Explore Materials',
      ctaHref: type === 'testimonials' ? '' : '/bundles',
      bgVariant: type === 'promo_banner' ? 'gold' : type === 'testimonials' ? 'white' : 'navy',
      desktopCols: type === 'testimonials' ? 2 : 1,
      mobileCols: 1,
      items: defaultItems,
    };
    setConfig((prev) => ({ ...prev, sections: [...prev.sections, section] }));
    setSelectedId(id);
    notify(`Added "${tpl.label}" section to draft.`, 'info');
  };

  const duplicateSection = (section: SiteSection) => {
    const id = `${section.id}-copy-${Date.now().toString(36).slice(-4)}`;
    const clone: SiteSection = {
      ...section,
      id,
      label: `${section.label} (Copy)`,
      items: section.items?.map((i, idx) => ({ ...i, id: `${id}-item-${idx}` })),
    };
    setConfig((prev) => {
      const idx = prev.sections.findIndex((s) => s.id === section.id);
      const next = [...prev.sections];
      next.splice(idx + 1, 0, clone);
      return { ...prev, sections: next };
    });
    setSelectedId(id);
  };

  const deleteSection = (id: string) => {
    if (config.sections.length <= 1) {
      notify('At least one section must remain on the homepage.', 'error');
      return;
    }
    setConfig((prev) => {
      const next = prev.sections.filter((s) => s.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id || '');
      return { ...prev, sections: next };
    });
    setConfirmDeleteId(null);
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    const res = await saveSiteDraft(firebaseUser, config, actorEmail);
    setSaving(false);
    if (!res.ok) {
      notify(res.error || 'Could not save draft.', 'error');
      return;
    }
    if (res.draft) setConfig(res.draft);
    notify('Website Builder draft saved securely.', 'success');
  };

  const handlePublish = async () => {
    setPublishing(true);
    const res = await publishSiteConfig(
      firebaseUser,
      config,
      publishLabel.trim() || `Live update v${config.revision + 1}`,
      actorEmail
    );
    setPublishing(false);
    setConfirmPublish(false);
    setPublishLabel('');
    if (!res.ok) {
      notify(res.error || 'Publish failed.', 'error');
      return;
    }
    if (res.published) setConfig(res.published);
    if (res.revisions) setRevisions(res.revisions);
    await refreshSiteConfig();
    notify('Published live to the storefront!', 'success');
  };

  const handleRestore = async (revId: string) => {
    setPublishing(true);
    const res = await restoreSiteRevision(firebaseUser, revId, actorEmail);
    setPublishing(false);
    if (!res.ok) {
      notify(res.error || 'Restore failed.', 'error');
      return;
    }
    if (res.published) setConfig(res.published);
    if (res.revisions) setRevisions(res.revisions);
    await refreshSiteConfig();
    notify('Previous revision restored and published live.', 'success');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 border border-[#0B132B]/10 bg-white p-10 text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading Website Builder...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
        <div>
          <h2 className="font-editorial text-lg font-bold text-[#0B132B] dark:text-[#FAF9F6]">
            Dynamic Website Builder
          </h2>
          <p className="text-xs text-[#64748B] tabular-nums dark:text-[#94A3B8]">
            Live Revision v{config.revision} · Drag sections to reorder, preview across devices, and publish when ready.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSaveDraft}
            disabled={saving || publishing}
            className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#0B132B]/20 px-4 py-2 text-xs font-semibold hover:border-[#D4AF37] disabled:opacity-50 dark:border-white/20 cursor-pointer"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>Save Draft</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmPublish(true)}
            disabled={saving || publishing}
            className="inline-flex min-h-[40px] items-center gap-1.5 bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-50 dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer"
          >
            <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Publish Live</span>
          </button>
        </div>
      </div>

      {/* Inline Publish Confirmation */}
      {confirmPublish && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#D4AF37]/60 bg-[#FEF3C7]/60 p-4 dark:bg-[#D4AF37]/10">
          <div className="min-w-[240px] flex-1 space-y-1">
            <p className="text-xs font-bold text-[#0B132B] dark:text-[#FAF9F6]">
              Confirm Live Publication
            </p>
            <input
              type="text"
              value={publishLabel}
              onChange={(e) => setPublishLabel(e.target.value)}
              placeholder="Optional change note (e.g., Added JRBT promo banner)"
              className="w-full max-w-md border border-[#0B132B]/20 bg-white px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePublish}
              disabled={publishing}
              className="inline-flex min-h-[38px] items-center gap-1.5 bg-[#059669] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
            >
              {publishing && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Confirm Publish</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmPublish(false)}
              className="min-h-[38px] px-3 py-2 text-xs font-medium text-[#64748B] hover:text-[#0B132B] dark:text-[#CBD5E1] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#0B132B]/10 pb-2 dark:border-white/10">
        {[
          { id: 'sections' as const, label: 'Homepage Sections' },
          { id: 'announcement' as const, label: 'Announcement Bar & Popup' },
          { id: 'revisions' as const, label: `Revisions (${revisions.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSubTab(tab.id)}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeSubTab === tab.id
                ? 'border-b-2 border-[#D4AF37] text-[#0B132B] dark:text-[#D4AF37]'
                : 'text-[#64748B] hover:text-[#0B132B] dark:text-[#94A3B8]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeSubTab === 'sections' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left: Ordered Section List */}
          <div className="space-y-3 xl:col-span-4">
            <div className="flex flex-wrap gap-1.5">
              {NEW_SECTION_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.type}
                  type="button"
                  onClick={() => addSection(tpl.type)}
                  className="inline-flex items-center gap-1 border border-dashed border-[#0B132B]/25 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:border-[#D4AF37] dark:border-white/25 dark:bg-[#0E1833] cursor-pointer"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>{tpl.label}</span>
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {config.sections.map((section, idx) => {
                const active = selectedSection?.id === section.id;
                return (
                  <div
                    key={section.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null) moveSection(dragIdx, idx);
                      setDragIdx(null);
                    }}
                    className={`flex items-center gap-2 border p-3 transition-colors ${
                      active
                        ? 'border-[#D4AF37] bg-[#FAF9F6] dark:bg-[#162440]'
                        : 'border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]'
                    }`}
                  >
                    <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-[#64748B]" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => setSelectedId(section.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="truncate text-xs font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                        {section.label}
                      </div>
                      <div className="truncate text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        {section.type} · {section.enabled ? 'Visible' : 'Hidden'}
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => moveSection(idx, idx - 1)}
                        disabled={idx === 0}
                        aria-label={`Move ${section.label} up`}
                        className="p-1 text-[#64748B] hover:text-[#0B132B] disabled:opacity-30 dark:hover:text-white cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSection(idx, idx + 1)}
                        disabled={idx === config.sections.length - 1}
                        aria-label={`Move ${section.label} down`}
                        className="p-1 text-[#64748B] hover:text-[#0B132B] disabled:opacity-30 dark:hover:text-white cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSection(section.id, { enabled: !section.enabled })}
                        aria-label={section.enabled ? `Hide ${section.label}` : `Show ${section.label}`}
                        className="p-1 text-[#64748B] hover:text-[#D4AF37] cursor-pointer"
                      >
                        {section.enabled ? (
                          <Eye className="h-3.5 w-3.5 text-[#059669]" aria-hidden="true" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Selected Section Editor + Live Layout Preview */}
          <div className="space-y-6 xl:col-span-8">
            {selectedSection && (
              <div className="space-y-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#0B132B] dark:text-[#FAF9F6]">
                    Edit: {selectedSection.label}
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => duplicateSection(selectedSection)}
                      className="inline-flex items-center gap-1 border border-[#0B132B]/20 px-2.5 py-1.5 text-[11px] font-semibold hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      <span>Duplicate</span>
                    </button>
                    {confirmDeleteId === selectedSection.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => deleteSection(selectedSection.id)}
                          className="bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 text-[11px] text-[#64748B] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedSection.id)}
                        className="inline-flex items-center gap-1 border border-rose-500/30 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Internal Label</label>
                    <input
                      type="text"
                      value={selectedSection.label}
                      onChange={(e) => updateSection(selectedSection.id, { label: e.target.value })}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Badge / Eyebrow</label>
                    <input
                      type="text"
                      value={selectedSection.badgeText || ''}
                      onChange={(e) => updateSection(selectedSection.id, { badgeText: e.target.value })}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium">Headline Title</label>
                    <input
                      type="text"
                      value={selectedSection.title}
                      onChange={(e) => updateSection(selectedSection.id, { title: e.target.value })}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium">Subtitle / Description</label>
                    <textarea
                      rows={2}
                      value={selectedSection.subtitle}
                      onChange={(e) => updateSection(selectedSection.id, { subtitle: e.target.value })}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Primary Button Label</label>
                    <input
                      type="text"
                      value={selectedSection.ctaLabel || ''}
                      onChange={(e) => updateSection(selectedSection.id, { ctaLabel: e.target.value })}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Primary Button URL</label>
                    <input
                      type="text"
                      value={selectedSection.ctaHref || ''}
                      onChange={(e) => updateSection(selectedSection.id, { ctaHref: e.target.value })}
                      placeholder="/bundles or https://..."
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Background Style</label>
                    <select
                      value={selectedSection.bgVariant}
                      onChange={(e) => updateSection(selectedSection.id, { bgVariant: e.target.value as BgVariant })}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                    >
                      <option value="navy">Midnight Navy</option>
                      <option value="ivory">Ivory Cream</option>
                      <option value="white">Crisp White</option>
                      <option value="gold">Warm Gold Highlight</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium">Desktop Cols</label>
                      <select
                        value={selectedSection.desktopCols}
                        onChange={(e) =>
                          updateSection(selectedSection.id, {
                            desktopCols: Number(e.target.value) as 1 | 2 | 3 | 4,
                          })
                        }
                        className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-2 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                      >
                        {[1, 2, 3, 4].map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium">Mobile Cols</label>
                      <select
                        value={selectedSection.mobileCols}
                        onChange={(e) =>
                          updateSection(selectedSection.id, {
                            mobileCols: Number(e.target.value) as 1 | 2,
                          })
                        }
                        className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-2 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                      >
                        <option value={1}>1</option>
                        <option value={2}>2</option>
                      </select>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium">Optional Image URL (HTTPS)</label>
                    <input
                      type="text"
                      value={selectedSection.imageUrl || ''}
                      onChange={(e) => updateSection(selectedSection.id, { imageUrl: e.target.value })}
                      placeholder="https://..."
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                </div>

                {/* Structured Items Editor (Testimonials / Highlights) */}
                {selectedSection.type === 'testimonials' && (
                  <div className="space-y-2 border-t border-[#0B132B]/10 pt-3 dark:border-white/10">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">Testimonial Entries</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateSection(selectedSection.id, {
                            items: [
                              ...(selectedSection.items || []),
                              {
                                id: `item-${Date.now()}`,
                                title: 'Aspirant Name',
                                meta: 'Exam Track',
                                body: 'Share how NETDigital helped your preparation.',
                              },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8A6208] dark:text-[#D4AF37] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Add Entry</span>
                      </button>
                    </div>
                    {(selectedSection.items || []).map((item, idx) => (
                      <div key={item.id} className="grid grid-cols-1 gap-2 border border-[#0B132B]/10 p-3 sm:grid-cols-2 dark:border-white/10">
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) => {
                            const next = [...(selectedSection.items || [])];
                            next[idx] = { ...item, title: e.target.value };
                            updateSection(selectedSection.id, { items: next });
                          }}
                          placeholder="Name"
                          className="border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                        />
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={item.meta || ''}
                            onChange={(e) => {
                              const next = [...(selectedSection.items || [])];
                              next[idx] = { ...item, meta: e.target.value };
                              updateSection(selectedSection.id, { items: next });
                            }}
                            placeholder="Exam / Role"
                            className="flex-1 border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                          />
                          <button
                            type="button"
                            aria-label="Remove entry"
                            onClick={() =>
                              updateSection(selectedSection.id, {
                                items: (selectedSection.items || []).filter((it) => it.id !== item.id),
                              })
                            }
                            className="px-2 text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={item.body}
                          onChange={(e) => {
                            const next = [...(selectedSection.items || [])];
                            next[idx] = { ...item, body: e.target.value };
                            updateSection(selectedSection.id, { items: next });
                          }}
                          placeholder="Quote text"
                          className="sm:col-span-2 border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Desktop / Mobile Wireframe Preview */}
            <div className="border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                  Live Layout Preview
                </span>
                <div className="flex items-center border border-[#0B132B]/15 dark:border-white/15">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('desktop')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      previewMode === 'desktop' ? 'bg-[#0B132B] text-white dark:bg-[#D4AF37] dark:text-[#0B132B]' : ''
                    }`}
                  >
                    <Monitor className="h-3 w-3" aria-hidden="true" />
                    <span>Desktop</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('mobile')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      previewMode === 'mobile' ? 'bg-[#0B132B] text-white dark:bg-[#D4AF37] dark:text-[#0B132B]' : ''
                    }`}
                  >
                    <Smartphone className="h-3 w-3" aria-hidden="true" />
                    <span>Mobile</span>
                  </button>
                </div>
              </div>
              <div
                className={`mx-auto space-y-2 transition-all ${
                  previewMode === 'mobile' ? 'max-w-[360px] border-x border-[#0B132B]/15 px-2' : 'w-full'
                }`}
              >
                {config.sections
                  .filter((s) => s.enabled)
                  .map((s, idx) => (
                    <div
                      key={s.id}
                      onClick={() => setSelectedId(s.id)}
                      className={`cursor-pointer border p-3 transition-all ${BG_PREVIEW_CLASS[s.bgVariant]} ${
                        selectedId === s.id ? 'ring-2 ring-[#D4AF37]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] uppercase tracking-wider opacity-75">
                        <span>{idx + 1}. {s.badgeText || s.type}</span>
                        <span>{previewMode === 'mobile' ? `${s.mobileCols} col` : `${s.desktopCols} cols`}</span>
                      </div>
                      <p className="mt-1 font-editorial text-sm font-bold">{s.title}</p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] opacity-80">{s.subtitle}</p>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeSubTab === 'announcement' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Top Announcement Bar</h3>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.announcement.enabled}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      announcement: { ...prev.announcement, enabled: e.target.checked },
                    }))
                  }
                />
                <span>Enabled</span>
              </label>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Banner Text</label>
              <input
                type="text"
                value={config.announcement.text}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    announcement: { ...prev.announcement, text: e.target.value },
                  }))
                }
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Link URL (optional)</label>
              <input
                type="text"
                value={config.announcement.href}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    announcement: { ...prev.announcement, href: e.target.value },
                  }))
                }
                placeholder="/mock-tests"
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
          </div>

          <div className="space-y-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Promotional Popup</h3>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.popup.enabled}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      popup: { ...prev.popup, enabled: e.target.checked },
                    }))
                  }
                />
                <span>Enabled</span>
              </label>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Popup Title</label>
              <input
                type="text"
                value={config.popup.title}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    popup: { ...prev.popup, title: e.target.value },
                  }))
                }
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Message</label>
              <textarea
                rows={2}
                value={config.popup.message}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    popup: { ...prev.popup, message: e.target.value },
                  }))
                }
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">CTA Label</label>
                <input
                  type="text"
                  value={config.popup.ctaLabel}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      popup: { ...prev.popup, ctaLabel: e.target.value },
                    }))
                  }
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">CTA URL</label>
                <input
                  type="text"
                  value={config.popup.ctaHref}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      popup: { ...prev.popup, ctaHref: e.target.value },
                    }))
                  }
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Display Frequency</label>
                <select
                  value={config.popup.frequency}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      popup: {
                        ...prev.popup,
                        frequency: e.target.value as SiteConfig['popup']['frequency'],
                      },
                    }))
                  }
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                >
                  <option value="once_per_session">Once per session</option>
                  <option value="once_per_day">Once per day</option>
                  <option value="always">Every page load</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeSubTab === 'revisions' && (
        <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="border-b border-[#0B132B]/10 text-[#64748B] dark:border-white/10">
              <tr>
                <th className="px-4 py-3 font-medium">Revision</th>
                <th className="px-4 py-3 font-medium">Label</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Published By</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
              {revisions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#64748B]">
                    No published revisions yet. Publish your first change to create a rollback point.
                  </td>
                </tr>
              ) : (
                revisions.map((rev) => (
                  <tr key={rev.id}>
                    <td className="px-4 py-3 font-semibold tabular-nums">v{rev.revision}</td>
                    <td className="px-4 py-3">{rev.label}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold ${
                          rev.status === 'published'
                            ? 'text-[#059669] dark:text-emerald-400'
                            : 'text-[#64748B]'
                        }`}
                      >
                        {rev.status === 'published' ? 'Live' : 'Archived'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#64748B] dark:text-[#94A3B8]">{rev.createdBy}</td>
                    <td className="px-4 py-3 tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                      {new Date(rev.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {rev.status === 'published' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#059669]">
                          <History className="h-3 w-3" aria-hidden="true" /> Current
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRestore(rev.id)}
                          disabled={publishing}
                          className="inline-flex items-center gap-1 border border-[#0B132B]/20 px-2.5 py-1 text-[11px] font-semibold hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>Restore</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
