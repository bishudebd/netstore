import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, Loader2, Rocket, RotateCcw, Save, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  DEFAULT_SITE_CONFIG,
  applyAppearanceTokensToDocument,
  isValidHexColor,
  type AppearanceTokens,
  type SiteConfig,
} from '../shared/siteBuilder';
import { fetchAdminSiteConfig, publishSiteConfig, saveSiteDraft } from '../lib/adminApi';
import { AdminMediaLibrary } from './AdminMediaLibrary';

const COLOR_FIELDS: { key: keyof AppearanceTokens; label: string; hint: string }[] = [
  { key: 'primaryColor', label: 'Primary Navy', hint: 'Headers, primary buttons & dark surfaces' },
  { key: 'secondaryColor', label: 'Secondary Navy', hint: 'Hover states & secondary panels' },
  { key: 'accentColor', label: 'Luxury Gold Accent', hint: 'Highlights, borders & key CTAs' },
  { key: 'ivoryColor', label: 'Ivory Background', hint: 'Primary reading canvas' },
  { key: 'successColor', label: 'Success Emerald', hint: 'Verified badges & positive indicators' },
  { key: 'headingColor', label: 'Heading Color', hint: 'Primary editorial heading ink' },
  { key: 'textColor', label: 'Body Text Color', hint: 'Standard paragraph copy ink' },
];

export const AdminAppearancePanel: React.FC = () => {
  const { firebaseUser, session, notify, refreshSiteConfig } = useStore();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [mediaPickTarget, setMediaPickTarget] = useState<'logoUrl' | 'faviconUrl' | null>(null);
  const actorEmail = session?.email || firebaseUser?.email || 'bishudeb@netoday.in';

  useEffect(() => {
    let mounted = true;
    (async () => {
      const res = await fetchAdminSiteConfig(firebaseUser);
      if (!mounted) return;
      if (res.ok && (res.draft || res.published)) {
        setConfig(res.draft || res.published || DEFAULT_SITE_CONFIG);
      }
      setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [firebaseUser]);

  const updateAppearance = <K extends keyof AppearanceTokens>(key: K, value: AppearanceTokens[K]) => {
    setConfig((prev) => {
      const nextApp = { ...prev.appearance, [key]: value };
      return { ...prev, appearance: nextApp };
    });
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    const res = await saveSiteDraft(firebaseUser, config, actorEmail);
    setSaving(false);
    if (!res.ok) {
      notify(res.error || 'Could not save appearance draft.', 'error');
      return;
    }
    notify('Appearance & system settings saved as draft.', 'success');
  };

  const handlePublish = async () => {
    setSaving(true);
    const res = await publishSiteConfig(firebaseUser, config, 'Updated brand appearance & system settings', actorEmail);
    setSaving(false);
    if (!res.ok) {
      notify(res.error || 'Failed to publish appearance changes.', 'error');
      return;
    }
    if (res.published) {
      setConfig(res.published);
      applyAppearanceTokensToDocument(res.published.appearance);
    }
    await refreshSiteConfig();
    notify('Brand appearance published live.', 'success');
  };

  const handleResetDefaults = () => {
    setConfig((prev) => ({
      ...prev,
      appearance: { ...DEFAULT_SITE_CONFIG.appearance },
    }));
    notify('Reset design tokens to default palette. Publish to apply live.', 'info');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 border border-[#0B132B]/10 bg-white p-10 text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading Appearance & System Settings...</span>
      </div>
    );
  }

  const app = config.appearance;
  const sys = config.system;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
        <div>
          <h2 className="font-editorial text-lg font-bold text-[#0B132B] dark:text-[#FAF9F6]">
            Global Appearance & System Settings
          </h2>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Manage validated brand colors, typography presets, spacing, and operational controls without code.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#0B132B]/20 px-3 py-2 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Palette</span>
          </button>
          <button
            type="button"
            onClick={handleSaveDraft}
            disabled={saving}
            className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#0B132B]/20 px-4 py-2 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Save Draft</span>
          </button>
          <button
            type="button"
            onClick={handlePublish}
            disabled={saving}
            className="inline-flex min-h-[40px] items-center gap-1.5 bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Rocket className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>Publish Live</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Brand Identity */}
        <div className="space-y-4 border border-[#0B132B]/10 bg-white p-5 lg:col-span-6 dark:border-white/10 dark:bg-[#0E1833]">
          <h3 className="text-sm font-bold">Brand Identity</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Brand Name</label>
              <input
                type="text"
                value={app.brandName}
                onChange={(e) => updateAppearance('brandName', e.target.value)}
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Highlight Word</label>
              <input
                type="text"
                value={app.brandHighlight}
                onChange={(e) => updateAppearance('brandHighlight', e.target.value)}
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Tagline</label>
              <input
                type="text"
                value={app.tagline}
                onChange={(e) => updateAppearance('tagline', e.target.value)}
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Logo URL (HTTPS or /path)</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={app.logoUrl}
                  onChange={(e) => updateAppearance('logoUrl', e.target.value)}
                  placeholder="/logo.png"
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
                <button
                  type="button"
                  onClick={() => setMediaPickTarget('logoUrl')}
                  title="Pick logo from Media Library"
                  className="shrink-0 border border-[#0B132B]/20 px-2.5 py-2 text-xs hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                >
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Favicon URL</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={app.faviconUrl}
                  onChange={(e) => updateAppearance('faviconUrl', e.target.value)}
                  placeholder="/favicon.ico"
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
                <button
                  type="button"
                  onClick={() => setMediaPickTarget('faviconUrl')}
                  title="Pick favicon from Media Library"
                  className="shrink-0 border border-[#0B132B]/20 px-2.5 py-2 text-xs hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                >
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <h3 className="pt-2 text-sm font-bold">Color Tokens</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {COLOR_FIELDS.map(({ key, label, hint }) => {
              const rawValue = app[key];
              const value = rawValue ? String(rawValue) : key === 'headingColor' ? '#071426' : key === 'textColor' ? '#1E293B' : '';
              const valid = isValidHexColor(value);
              return (
                <div key={key} className="space-y-1">
                  <label className="block text-xs font-medium">{label}</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={valid ? value : '#0B132B'}
                      onChange={(e) => updateAppearance(key, e.target.value.toUpperCase() as never)}
                      aria-label={`${label} color picker`}
                      className="h-9 w-11 shrink-0 cursor-pointer border border-[#0B132B]/20 bg-transparent p-0.5"
                    />
                    <input
                      type="text"
                      value={value}
                      onChange={(e) => updateAppearance(key, e.target.value as never)}
                      className={`w-full border px-2.5 py-2 font-mono text-xs ${
                        valid
                          ? 'border-[#0B132B]/20 bg-[#FAF9F6] dark:border-white/20 dark:bg-[#0B132B]'
                          : 'border-rose-500 bg-rose-50 dark:bg-rose-950/30'
                      }`}
                    />
                  </div>
                  <p className="text-[10px] text-[#64748B]">{hint}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Typography & Layout Tokens + Live Preview Card */}
        <div className="space-y-4 lg:col-span-6">
          <div className="space-y-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
            <h3 className="text-sm font-bold">Typography, Layout & Component Styles</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Typography Preset</label>
                <select
                  value={app.typographyPreset}
                  onChange={(e) => updateAppearance('typographyPreset', e.target.value as AppearanceTokens['typographyPreset'])}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                >
                  <option value="editorial">Editorial (Playfair + Jakarta)</option>
                  <option value="modern">Modern Sans (Jakarta / Inter)</option>
                  <option value="classic">Classic Serif (Editorial Focus)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Font Scale</label>
                <select
                  value={app.fontScale}
                  onChange={(e) => updateAppearance('fontScale', e.target.value as AppearanceTokens['fontScale'])}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                >
                  <option value="compact">Compact (14px base)</option>
                  <option value="default">Default (16px base)</option>
                  <option value="comfortable">Comfortable (17px base)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Button Style</label>
                <select
                  value={app.buttonStyle}
                  onChange={(e) => updateAppearance('buttonStyle', e.target.value as AppearanceTokens['buttonStyle'])}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                >
                  <option value="rounded">Rounded</option>
                  <option value="sharp">Sharp Editorial</option>
                  <option value="pill">Pill</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Card Style</label>
                <select
                  value={app.cardStyle}
                  onChange={(e) => updateAppearance('cardStyle', e.target.value as AppearanceTokens['cardStyle'])}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                >
                  <option value="elevated">Elevated Shadow</option>
                  <option value="bordered">Crisp Bordered</option>
                  <option value="flat">Flat Minimal</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Section Spacing</label>
                <select
                  value={app.sectionSpacing}
                  onChange={(e) => updateAppearance('sectionSpacing', e.target.value as AppearanceTokens['sectionSpacing'])}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                >
                  <option value="compact">Compact</option>
                  <option value="balanced">Balanced</option>
                  <option value="spacious">Spacious</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Corner Radius</label>
                <select
                  value={app.borderRadius}
                  onChange={(e) => updateAppearance('borderRadius', e.target.value as AppearanceTokens['borderRadius'])}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                >
                  <option value="none">None (0px)</option>
                  <option value="subtle">Subtle (4px)</option>
                  <option value="medium">Medium (12px)</option>
                  <option value="soft">Soft (20px)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Container Width</label>
                <select
                  value={app.containerWidth || 'standard'}
                  onChange={(e) => updateAppearance('containerWidth', e.target.value as AppearanceTokens['containerWidth'])}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                >
                  <option value="standard">Standard (1280px)</option>
                  <option value="wide">Wide (1440px)</option>
                  <option value="full">Full Width</option>
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={app.mobileNavEnabled !== false}
                    onChange={(e) => updateAppearance('mobileNavEnabled', e.target.checked)}
                  />
                  <span>Show Mobile Bottom Nav</span>
                </label>
              </div>
            </div>
          </div>

          {/* Live Swatch Card */}
          <div
            className="border border-[#0B132B]/15 p-5"
            style={{ backgroundColor: isValidHexColor(app.primaryColor) ? app.primaryColor : '#071426', color: isValidHexColor(app.ivoryColor) ? app.ivoryColor : '#FAF9F6' }}
          >
            <p className="text-[11px] font-semibold uppercase tracking-widest opacity-80">Live Token Preview</p>
            <h4 className="font-editorial mt-1 text-2xl font-bold">
              {app.brandName}{' '}
              <span style={{ color: isValidHexColor(app.accentColor) ? app.accentColor : '#E8B73E' }}>
                {app.brandHighlight}
              </span>
            </h4>
            <p className="mt-1 text-xs opacity-85">{app.tagline}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <span
                className="px-4 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: isValidHexColor(app.accentColor) ? app.accentColor : '#E8B73E',
                  color: isValidHexColor(app.primaryColor) ? app.primaryColor : '#071426',
                }}
              >
                Primary CTA
              </span>
              <span
                className="px-4 py-2 text-xs font-semibold text-white"
                style={{ backgroundColor: isValidHexColor(app.successColor) ? app.successColor : '#059669' }}
              >
                Instant PDF Ready
              </span>
            </div>
          </div>

          {/* System Flags & Contact Info */}
          <div className="space-y-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
            <h3 className="text-sm font-bold">Operations & Maintenance Mode</h3>
            <label className="flex items-start gap-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={sys.maintenanceMode}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    system: { ...prev.system, maintenanceMode: e.target.checked },
                  }))
                }
                className="mt-0.5"
              />
              <span>
                <span className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">Enable Maintenance Notice</span>
                <span className="block text-[#64748B] dark:text-[#94A3B8]">
                  Displays a maintenance banner on public pages without locking out /admin.
                </span>
              </span>
            </label>
            <textarea
              rows={2}
              value={sys.maintenanceMessage}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  system: { ...prev.system, maintenanceMessage: e.target.value },
                }))
              }
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Support Email</label>
                <input
                  type="email"
                  value={sys.supportEmail}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      system: { ...prev.system, supportEmail: e.target.value },
                    }))
                  }
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Address</label>
                <input
                  type="text"
                  value={sys.address}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      system: { ...prev.system, address: e.target.value },
                    }))
                  }
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Telegram URL</label>
                <input
                  type="text"
                  value={sys.socialLinks.telegram}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      system: {
                        ...prev.system,
                        socialLinks: { ...prev.system.socialLinks, telegram: e.target.value },
                      },
                    }))
                  }
                  placeholder="https://t.me/..."
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">YouTube URL</label>
                <input
                  type="text"
                  value={sys.socialLinks.youtube}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      system: {
                        ...prev.system,
                        socialLinks: { ...prev.system.socialLinks, youtube: e.target.value },
                      },
                    }))
                  }
                  placeholder="https://youtube.com/..."
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {mediaPickTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071426]/70 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#D4AF37]/40 bg-white shadow-2xl dark:bg-[#0E1833]">
            <div className="flex items-center justify-between border-b border-[#0B132B]/10 px-5 py-3 dark:border-white/10">
              <h3 className="text-sm font-bold">
                Select {mediaPickTarget === 'logoUrl' ? 'Brand Logo' : 'Favicon'} from Media Library
              </h3>
              <button
                type="button"
                onClick={() => setMediaPickTarget(null)}
                aria-label="Close media picker"
                className="p-1 text-[#64748B] hover:text-[#0B132B] dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-5">
              <AdminMediaLibrary
                onSelect={(item) => {
                  updateAppearance(mediaPickTarget, item.url);
                  setMediaPickTarget(null);
                  notify(`Selected ${item.fileName}. Publish to apply live.`, 'success');
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
