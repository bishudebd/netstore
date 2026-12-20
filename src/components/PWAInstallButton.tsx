import React from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'footer' | 'inline';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'footer',
  className = '',
}) => {
  const { canInstall, isInstalled, showIOSGuide, promptInstall, dismissIOSGuide } = usePWAInstall();

  if (isInstalled || !canInstall) return null;

  return (
    <>
      <button
        type="button"
        onClick={promptInstall}
        className={
          variant === 'footer'
            ? `inline-flex min-h-[44px] items-center gap-2 border border-[#D4AF37]/50 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#D4AF37] transition-colors hover:bg-[#D4AF37]/10 cursor-pointer ${className}`
            : `inline-flex min-h-[44px] items-center gap-2 border border-[#0B132B]/20 dark:border-[#D4AF37]/40 px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-[#0B132B] dark:text-[#D4AF37] hover:bg-[#0B132B]/5 dark:hover:bg-[#D4AF37]/10 transition-colors cursor-pointer ${className}`
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Install App
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0B132B]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Install NEToday App on iOS"
        >
          <div className="w-full max-w-sm border border-[#0B132B]/15 bg-[#FAF9F6] p-6 text-[#0B132B] shadow-2xl dark:border-[#D4AF37]/30 dark:bg-[#0B132B] dark:text-[#F4F2EC]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8C6D14] dark:text-[#D4AF37]">
                  Home Screen App
                </p>
                <h2 className="mt-1 font-editorial text-xl font-semibold">Install NEToday</h2>
              </div>
              <button
                type="button"
                onClick={dismissIOSGuide}
                aria-label="Close install instructions"
                className="inline-flex h-11 w-11 items-center justify-center text-[#64748B] hover:text-[#0B132B] dark:hover:text-[#F4F2EC] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#475569] dark:text-slate-300">
              In Safari, tap the <Share className="mx-0.5 inline h-4 w-4 text-[#0B132B] dark:text-[#D4AF37]" aria-hidden="true" />{' '}
              <strong>Share</strong> button, then choose <strong>Add to Home Screen</strong> for instant mobile access.
            </p>
            <button
              type="button"
              onClick={dismissIOSGuide}
              className="mt-5 min-h-[44px] w-full bg-[#0B132B] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
