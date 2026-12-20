import React from 'react';
import { ArrowLeft, Compass } from 'lucide-react';
import { AppLink } from '../components/AppLink';

export const NotFoundPage: React.FC<{ path?: string }> = ({ path }) => {
  return (
    <div className="mx-auto max-w-3xl px-4 py-24 text-center sm:px-6">
      <div className="mx-auto flex h-14 w-14 items-center justify-center border border-[#D4AF37]/40 bg-white text-[#8C6D14] dark:bg-[#0E1833] dark:text-[#D4AF37]">
        <Compass className="h-6 w-6" strokeWidth={1.75} />
      </div>
      <p className="mt-6 text-xs font-medium tracking-[0.16em] text-[#8C6D14] dark:text-[#D4AF37]">
        HTTP 404 · PAGE NOT FOUND
      </p>
      <h1 className="font-editorial mt-2 text-3xl font-semibold tracking-tight text-[#0B132B] sm:text-5xl dark:text-[#FAF9F6]">
        This Edition Could Not Be Found
      </h1>
      <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[#64748B] sm:text-base dark:text-[#B0BBD0]">
        The URL{path ? ` "${path}"` : ''} does not match any published page, exam category, or digital study guide in our catalogue.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <AppLink
          to={{ page: 'home' }}
          className="flex min-h-[44px] items-center gap-2 bg-[#0B132B] px-6 py-2.5 text-sm font-semibold text-[#FAF9F6] transition-colors hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Return Home</span>
        </AppLink>
        <AppLink
          to={{ page: 'products' }}
          className="min-h-[44px] flex items-center border border-[#0B132B]/25 px-6 py-2.5 text-sm font-semibold text-[#0B132B] transition-colors hover:border-[#D4AF37] dark:border-white/25 dark:text-[#FAF9F6]"
        >
          Browse All Editions
        </AppLink>
      </div>
    </div>
  );
};
