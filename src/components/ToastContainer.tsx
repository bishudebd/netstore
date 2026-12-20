import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useStore();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-16 right-4 z-50 flex w-full max-w-sm flex-col gap-2 md:bottom-6 md:right-6"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'error'
              ? AlertCircle
              : Info;
        const toneClasses =
          toast.tone === 'success'
            ? 'border-[#059669]/35 bg-white text-[#0B132B] dark:border-emerald-800 dark:bg-[#0B132B] dark:text-[#FAF9F6]'
            : toast.tone === 'error'
              ? 'border-rose-300 bg-white text-[#0B132B] dark:border-rose-800 dark:bg-[#0B132B] dark:text-[#FAF9F6]'
              : 'border-[#D4AF37]/45 bg-white text-[#0B132B] dark:border-[#D4AF37]/45 dark:bg-[#0B132B] dark:text-[#FAF9F6]';
        const iconClasses =
          toast.tone === 'success'
            ? 'text-[#059669] dark:text-emerald-400'
            : toast.tone === 'error'
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-[#8C6D14] dark:text-[#D4AF37]';

        return (
          <div
            key={toast.id}
            className={`flex items-start gap-3 border px-4 py-3 shadow-lg ${toneClasses}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconClasses}`} />
            <p className="flex-1 text-sm leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="text-[#64748B] hover:text-[#0B132B] dark:hover:text-[#FAF9F6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
