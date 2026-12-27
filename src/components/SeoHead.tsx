import React, { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { cmsSlugForRoute } from '../shared/routes';
import { fetchPublicCmsPage } from '../lib/adminApi';
import type { CmsPageRecord } from '../shared/cmsBuilder';
import { getRouteSeoMeta } from '../shared/seo';
import type { SeoProduct, SeoCategory } from '../shared/seoCatalog';

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/**
 * Synchronizes document title, meta description, robots, self-referencing
 * canonical link, OpenGraph/Twitter cards, and JSON-LD on every route change.
 */
export const SeoHead: React.FC = () => {
  const { route, products, categories, blogArticles, productsLoadState, categoriesLoadState } = useStore();

  const slug = cmsSlugForRoute(route);
  const [cms, setCms] = useState<{slug:string;page:CmsPageRecord|null}|null>(null);
  useEffect(() => {
    let active=true;
    if(slug) fetchPublicCmsPage(slug).then(page=>{if(active)setCms({slug,page});});
    else setCms(null);
    return ()=>{active=false;};
  },[slug]);
  useEffect(() => {
    if (slug && cms?.slug !== slug) return;
    // Do not overwrite server-rendered metadata with missing-page metadata
    // while a valid direct-link catalogue request is still pending or failed.
    if (route.page === 'product' && productsLoadState !== 'ready' && !products.some(p => p.slug === route.slug && p.status === 'published')) return;
    if (route.page === 'products' && route.categorySlug && categoriesLoadState !== 'ready' && !categories.some(c => c.slug === route.categorySlug && c.status === 'active')) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://store.netoday.in';

    const seoCategories: SeoCategory[] = categories.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      order: c.order,
      status: c.status,
    }));

    const seoProducts: SeoProduct[] = products.map((p) => {
      const cat = categories.find((c) => c.id === p.categoryId);
      return {
        id: p.id,
        title: p.title,
        slug: p.slug,
        categoryId: p.categoryId,
        categoryName: cat?.name || 'Digital Edition',
        categorySlug: cat?.slug || 'digital-editions',
        shortDescription: p.shortDescription,
        fullDescription: p.fullDescription,
        regularPricePaise: p.regularPricePaise,
        discountedPricePaise: p.discountedPricePaise,
        coverImage: p.coverImage,
        fileFormat: p.fileFormat,
        fileSize: p.fileSize,
        pages: p.pages,
        language: p.language,
        author: p.author,
        version: p.version,
        lastUpdated: p.lastUpdated,
        tags: p.tags,
        seoTitle: p.seoTitle,
        metaDescription: p.metaDescription,
        featured: p.featured,
        bestseller: p.bestseller,
        isBundle: p.isBundle,
        isFree: p.isFree,
        status: p.status,
        tableOfContents: p.tableOfContents,
        samplePreviewNote: p.samplePreviewNote,
        sampleQuestions: p.sampleQuestions,
      };
    });

    const meta = getRouteSeoMeta(route, origin, {
      products: seoProducts,
      categories: seoCategories,
      blogArticles,
      cmsPage:cms?.slug===slug ? cms?.page||undefined : undefined,
    });

    document.title = meta.title;
    upsertMeta('name', 'description', meta.description);
    upsertMeta('name', 'robots', meta.robots);
    upsertMeta('property', 'og:type', meta.ogType);
    upsertMeta('property', 'og:title', meta.title);
    upsertMeta('property', 'og:description', meta.description);
    upsertMeta('property', 'og:image', meta.ogImage);
    upsertMeta('name', 'twitter:title', meta.title);
    upsertMeta('name', 'twitter:description', meta.description);
    upsertMeta('name', 'twitter:image', meta.ogImage);

    // Self-referencing canonical tag (removed on 404/noindex error routes)
    let canonical = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (meta.canonicalUrl) {
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.setAttribute('rel', 'canonical');
        document.head.appendChild(canonical);
      }
      canonical.setAttribute('href', meta.canonicalUrl);
      upsertMeta('property', 'og:url', meta.canonicalUrl);
    } else {
      canonical?.remove();
      document.head.querySelector('meta[property="og:url"]')?.remove();
    }

    // Replace JSON-LD scripts cleanly per route
    document.head.querySelectorAll('script[type="application/ld+json"][data-seo-ld="true"]').forEach((n) => n.remove());
    for (const ld of meta.jsonLd) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-seo-ld', 'true');
      script.textContent = JSON.stringify(ld);
      document.head.appendChild(script);
    }
  }, [route, products, categories, blogArticles, slug, cms, productsLoadState, categoriesLoadState]);

  return null;
};
