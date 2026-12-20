import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-50 flex items-center justify-center gap-2 border-b border-[#D4AF37]/40 bg-[#0B132B] px-4 py-2 text-xs font-medium text-[#FAF9F6]"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
      <span>You are offline. Browsing cached catalogue — cart changes remain saved on this device.</span>
    </div>
  );
};
