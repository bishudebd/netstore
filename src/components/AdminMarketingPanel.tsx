import React, { useEffect, useState } from 'react';
import { Loader2, Megaphone, Plus, Trash2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { MarketingCampaign } from '../shared/siteBuilder';
import {
  deleteMarketingCampaign,
  fetchMarketingCampaigns,
  saveMarketingCampaign,
} from '../lib/adminApi';

export const AdminMarketingPanel: React.FC = () => {
  const { firebaseUser, notify, refreshSiteConfig } = useStore();
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<MarketingCampaign[]>([]);
  const [kind, setKind] = useState<MarketingCampaign['kind']>('flash_sale');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [ctaLabel, setCtaLabel] = useState('View Offer');
  const [ctaHref, setCtaHref] = useState('/bundles');
  const [discountPercent, setDiscountPercent] = useState('');
  const [frequency, setFrequency] = useState<MarketingCampaign['frequency']>('once_per_session');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const res = await fetchMarketingCampaigns(firebaseUser);
      if (!mounted) return;
      if (res.ok) setCampaigns(res.campaigns);
      setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [firebaseUser]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      notify('Enter a campaign title.', 'error');
      return;
    }
    const res = await saveMarketingCampaign(firebaseUser, {
      kind,
      title: title.trim(),
      message: message.trim(),
      ctaLabel: ctaLabel.trim() || 'View Offer',
      ctaHref: ctaHref.trim() || '/bundles',
      discountPercent: discountPercent ? Number(discountPercent) : undefined,
      frequency,
      enabled: true,
    });
    if (!res.ok) {
      notify(res.error || 'Could not create campaign.', 'error');
      return;
    }
    if (res.campaigns) setCampaigns(res.campaigns);
    setTitle('');
    setMessage('');
    setDiscountPercent('');
    await refreshSiteConfig();
    notify('Marketing campaign saved.', 'success');
  };

  const handleToggle = async (cmp: MarketingCampaign) => {
    const res = await saveMarketingCampaign(firebaseUser, { ...cmp, enabled: !cmp.enabled });
    if (res.ok && res.campaigns) {
      setCampaigns(res.campaigns);
      await refreshSiteConfig();
      notify(cmp.enabled ? 'Campaign paused.' : 'Campaign activated.', 'info');
    }
  };

  const handleDelete = async (id: string) => {
    const res = await deleteMarketingCampaign(firebaseUser, id);
    if (res.ok && res.campaigns) {
      setCampaigns(res.campaigns);
      setConfirmDeleteId(null);
      await refreshSiteConfig();
      notify('Campaign removed.', 'info');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 border border-[#0B132B]/10 bg-white p-10 text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading Marketing Campaigns...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-center gap-2">
          <Megaphone className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
          <h2 className="font-editorial text-lg font-bold text-[#0B132B] dark:text-[#FAF9F6]">
            Marketing Campaigns, Flash Sales & Popups
          </h2>
        </div>
        <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
          Active campaigns are exposed on the public storefront config with safe URL validation and display-frequency controls.
        </p>

        <form onSubmit={handleCreate} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Campaign Type</label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as MarketingCampaign['kind'])}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            >
              <option value="flash_sale">Flash Sale</option>
              <option value="banner">Promo Banner</option>
              <option value="popup">Popup Campaign</option>
              <option value="referral">Referral Highlight</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Festive JRBT Bundle Offer"
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1 block text-xs font-medium">Message</label>
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Extra 20% off on combined Tripura GK + Reasoning packs."
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">CTA Label</label>
            <input
              type="text"
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">CTA Link (/path or https://)</label>
            <input
              type="text"
              value={ctaHref}
              onChange={(e) => setCtaHref(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Discount %</label>
              <input
                type="number"
                min={0}
                max={95}
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
                placeholder="20"
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-xs tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Frequency</label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as MarketingCampaign['frequency'])}
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-2 py-2 text-xs dark:border-white/20 dark:bg-[#0B132B]"
              >
                <option value="once_per_session">Session</option>
                <option value="once_per_day">Daily</option>
                <option value="always">Always</option>
              </select>
            </div>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center gap-1.5 bg-[#0B132B] px-5 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save Campaign</span>
            </button>
          </div>
        </form>
      </div>

      <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="border-b border-[#0B132B]/10 text-[#64748B] dark:border-white/10">
            <tr>
              <th className="px-4 py-3 font-medium">Campaign</th>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">Offer</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
            {campaigns.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[#64748B]">
                  No campaigns configured yet.
                </td>
              </tr>
            ) : (
              campaigns.map((cmp) => (
                <tr key={cmp.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{cmp.title}</div>
                    <div className="text-[11px] text-[#64748B]">{cmp.message}</div>
                  </td>
                  <td className="px-4 py-3 uppercase text-[11px] text-[#64748B]">{cmp.kind.replace('_', ' ')}</td>
                  <td className="px-4 py-3 tabular-nums">
                    {cmp.discountPercent ? `${cmp.discountPercent}% OFF` : cmp.ctaLabel}
                  </td>
                  <td className="px-4 py-3">
                    <span className={cmp.enabled ? 'font-semibold text-[#059669]' : 'text-[#64748B]'}>
                      {cmp.enabled ? 'Active' : 'Paused'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggle(cmp)}
                        className="border border-[#0B132B]/20 px-2.5 py-1 text-[11px] font-semibold hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                      >
                        {cmp.enabled ? 'Pause' : 'Activate'}
                      </button>
                      {confirmDeleteId === cmp.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDelete(cmp.id)}
                            className="bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-[11px] text-[#64748B] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(cmp.id)}
                          aria-label={`Delete ${cmp.title}`}
                          className="p-1 text-[#64748B] hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
