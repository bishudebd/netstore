import React, { useEffect, useState } from 'react';
import { Wrench } from 'lucide-react';

interface MaintenanceState {
  storefrontMaintenance: boolean;
  disableNewPurchases: boolean;
  restrictDownloads: boolean;
  message: string;
}

export const MaintenanceBanner: React.FC = () => {
  const [state, setState] = useState<MaintenanceState | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/maintenance/status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.ok) return;
        if (data.storefrontMaintenance || data.disableNewPurchases || data.restrictDownloads) {
          setState({
            storefrontMaintenance: Boolean(data.storefrontMaintenance),
            disableNewPurchases: Boolean(data.disableNewPurchases),
            restrictDownloads: Boolean(data.restrictDownloads),
            message: String(data.message || 'Scheduled maintenance is in progress.'),
          });
        }
      })
      .catch(() => {
        // Ignore network errors silently; OfflineIndicator handles offline state
      });
    return () => {
      active = false;
    };
  }, []);

  if (!state) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-[#D4AF37]/50 bg-[#0B132B] px-4 py-2.5 text-center text-xs text-[#FAF9F6]"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-2">
        <Wrench className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" />
        <span className="font-medium text-[#D4AF37]">
          {state.storefrontMaintenance ? 'Maintenance Mode:' : 'Temporary Service Notice:'}
        </span>
        <span>{state.message}</span>
      </div>
    </div>
  );
};
