import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { fetchPublicCmsPage } from '../lib/adminApi';
import type { CmsPageRecord } from '../shared/cmsBuilder';
import type { SiteSection } from '../shared/siteBuilder';
import { CmsSectionRenderer } from './CmsSectionRenderer';
import { NotFoundPage } from '../pages/NotFoundPage';

export const CmsCustomPage: React.FC<{ slug: string; fallback?: React.ReactNode; after?: React.ReactNode }> = ({ slug, fallback, after }) => {
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState<CmsPageRecord | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setPage(null);
    fetchPublicCmsPage(slug)
      .then((result) => {
        if (active) setPage(result);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading && fallback) return <>{fallback}</>;
  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-xs text-[#64748B]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading page...</span>
      </div>
    );
  }

  if (!page) {
    return <>{fallback || <NotFoundPage path={`/${slug}`} />}</>;
  }

  return (
    <div className="min-h-[60vh]">
      <div className="border-b border-[#0B132B]/10 bg-white px-4 py-10 dark:border-white/10 dark:bg-[#0B132B]">
        <div className="mx-auto max-w-7xl space-y-2">
          <h1 className="font-editorial text-3xl font-bold text-[#071426] dark:text-[#FAF9F6] sm:text-4xl">
            {page.title}
          </h1>
          {page.summary && (
            <p className="max-w-3xl text-sm text-[#64748B] dark:text-[#CBD5E1]">{page.summary}</p>
          )}
        </div>
      </div>
      <div className="space-y-4">
        {page.sections
          .filter((s) => s.enabled !== false && !s.deleted)
          .map((section) => (
            section.type === 'text_block' ? (
              <section key={section.id} className="mx-auto max-w-4xl px-4 py-5 sm:px-6">
                <h2 className="font-editorial text-xl font-semibold">{section.title}</h2>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#64748B] dark:text-[#CBD5E1]">{section.subtitle}</p>
                {section.ctaLabel && section.ctaHref && <a className="mt-4 inline-block font-semibold text-[#8C6D14] dark:text-[#D4AF37]" href={section.ctaHref}>{section.ctaLabel}</a>}
              </section>
            ) : <CmsSectionRenderer key={section.id} section={section as SiteSection} />
          ))}
      </div>
      {after}
    </div>
  );
};
