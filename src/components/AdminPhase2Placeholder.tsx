import React from 'react';
import { ArrowRight, Clock } from 'lucide-react';

export interface Phase2PlaceholderProps {
  moduleName: string;
  description: string;
  plannedFeatures: string[];
  tableReady?: string;
  relatedAction?: {
    label: string;
    onClick: () => void;
  };
}

export const AdminPhase2Placeholder: React.FC<Phase2PlaceholderProps> = ({
  moduleName,
  description,
  plannedFeatures,
  tableReady,
  relatedAction,
}) => {
  return (
    <div className="border border-[#0B132B]/12 bg-white p-8 space-y-6 dark:border-white/12 dark:bg-[#0E1833]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#0B132B]/10 pb-5 dark:border-white/10">
        <div className="space-y-2 max-w-2xl">
          <span className="inline-flex items-center gap-1.5 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#8C6D14] dark:text-[#F9D978]">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Scheduled for Phase 2
          </span>
          <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            {moduleName}
          </h2>
          <p className="text-sm leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
            {description}
          </p>
        </div>
        {relatedAction && (
          <button
            type="button"
            onClick={relatedAction.onClick}
            className="inline-flex min-h-[42px] items-center gap-2 bg-[#0B132B] px-4 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            <span>{relatedAction.label}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="border border-[#0B132B]/10 bg-[#FAF9F6] p-5 space-y-2.5 dark:border-white/10 dark:bg-[#0B132B]">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#0B132B] dark:text-[#D4AF37]">
            Planned Scope
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-xs text-[#64748B] dark:text-[#CBD5E1]">
            {plannedFeatures.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="border border-[#0B132B]/10 bg-[#FAF9F6] p-5 space-y-2 dark:border-white/10 dark:bg-[#0B132B]">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#0B132B] dark:text-[#D4AF37]">
            Database Foundation Status
          </p>
          <p className="text-xs leading-relaxed text-[#64748B] dark:text-[#CBD5E1]">
            {tableReady || 'Schema foundation has been prepared without affecting existing live tables or customer routes.'}
          </p>
        </div>
      </div>
    </div>
  );
};
