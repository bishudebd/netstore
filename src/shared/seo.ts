import type { CmsPageRecord } from './cmsBuilder.ts';
import type { AppRoute } from '../types/store.ts';
import {
  SEO_BLOG_ARTICLES,
  SEO_CATEGORIES,
  SEO_FAQS,
  SEO_POLICIES,
  SEO_PRODUCTS,
  SEO_STORE,
  formatSeoINR,
  type SeoBlogArticle,
  type SeoCategory,
  type SeoProduct,
} from './seoCatalog.ts';
import { POLICY_PATH_MAP, routeToPath } from './routes.ts';
import { INITIAL_MOCK_TESTS } from '../data/mockTests.ts';

export interface RouteSeoMeta {
  title: string;
  description: string;
  /** Absolute self-referencing canonical URL, or null on 404/noindex error routes */
  canonicalUrl: string | null;
  robots: 'index, follow' | 'noindex, nofollow';
  ogType: 'website' | 'product' | 'article';
  ogImage: string;
  httpStatus: 200 | 404 | 410;
  jsonLd: Record<string, unknown>[];
}

export interface SeoCatalogSource {
  cmsPage?: CmsPageRecord;
  products?: SeoProduct[];
  categories?: SeoCategory[];
  blogArticles?: SeoBlogArticle[];
  mockTests?: typeof INITIAL_MOCK_TESTS;
  faqs?: typeof SEO_FAQS;
}

export function normalizeBaseUrl(rawBase?: string): string {
  const cleaned = (rawBase || SEO_STORE.defaultDomain).trim().replace(/\/+$/, '');
  return cleaned || SEO_STORE.defaultDomain;
}

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toAbsoluteUrl(baseUrl: string, maybeRelative: string): string {
  if (/^https?:\/\//i.test(maybeRelative)) return maybeRelative;
  const path = maybeRelative.startsWith('/') ? maybeRelative : `/${maybeRelative}`;
  return `${baseUrl}${path}`;
}

export function getRouteSeoMeta(
  route: AppRoute,
  rawBaseUrl?: string,
  catalog?: SeoCatalogSource
): RouteSeoMeta {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  const products = (catalog?.products ?? SEO_PRODUCTS).filter((p) => p.status === 'published');
  const categories = (catalog?.categories ?? SEO_CATEGORIES).filter((c) => c.status === 'active');
  const blogArticles = catalog?.blogArticles ?? SEO_BLOG_ARTICLES;
  const defaultOgImage = toAbsoluteUrl(baseUrl, SEO_STORE.defaultOgImage);

  const organizationLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SEO_STORE.name,
    url: baseUrl,
    parentOrganization: {
      '@type': 'Organization',
      name: SEO_STORE.parentCompany,
      url: SEO_STORE.mainWebsiteUrl,
    },
    contactPoint: {
      '@type': 'ContactPoint',
      email: SEO_STORE.supportEmail,
      contactType: 'customer support',
      areaServed: 'IN',
    },
  };

  if (catalog?.cmsPage) {
    const p = catalog.cmsPage;
    const canonicalUrl = `${baseUrl}/${p.slug}`;
    return {title:p.seoTitle||p.title,description:p.metaDescription||p.summary||p.title,canonicalUrl,robots:'index, follow',ogType:'website',ogImage:defaultOgImage,httpStatus:200,jsonLd:[organizationLd,{'@context':'https://schema.org','@type':'WebPage',name:p.title,url:canonicalUrl}]};
  }

  if (route.page === 'home') {
    return {
      title: 'NEToday Digital Store – Exam Guides, MCQs & Study Notes',
      description:
        'Discover affordable Tripura & Northeast India competitive exam guides, MCQ question banks, mock tests, and ATS resume templates from NEToday Digital Store.',
      canonicalUrl: `${baseUrl}/`,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [
        organizationLd,
        {
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: SEO_STORE.name,
          url: `${baseUrl}/`,
          potentialAction: {
            '@type': 'SearchAction',
            target: `${baseUrl}/search?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        },
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: (catalog?.faqs ?? SEO_FAQS).map((faq) => ({
            '@type': 'Question',
            name: faq.q,
            acceptedAnswer: { '@type': 'Answer', text: faq.a },
          })),
        },
      ],
    };
  }

  if (route.page === 'product') {
    const product = products.find((p) => p.slug === route.slug);
    if (!product) {
      return {
        title: 'Edition Not Found (404) – NEToday Digital Store',
        description: 'The requested digital study guide or edition could not be found in the NEToday Digital Store catalogue.',
        canonicalUrl: null,
        robots: 'noindex, nofollow',
        ogType: 'website',
        ogImage: defaultOgImage,
        httpStatus: 404,
        jsonLd: [organizationLd],
      };
    }

    const url = `${baseUrl}/product/${encodeURIComponent(product.slug)}`;
    const imageUrl = toAbsoluteUrl(baseUrl, product.coverImage || SEO_STORE.defaultOgImage);
    const priceInr = product.isFree ? '0' : ((product.discountedPricePaise / 100).toFixed(product.discountedPricePaise % 100 === 0 ? 0 : 2));

    return {
      title: product.seoTitle || `${product.title} – NEToday Digital Store`,
      description: product.metaDescription || product.shortDescription,
      canonicalUrl: url,
      robots: 'index, follow',
      ogType: 'product',
      ogImage: imageUrl,
      httpStatus: 200,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: product.title,
          sku: product.id,
          description: product.fullDescription,
          image: [imageUrl],
          category: product.categoryName,
          brand: { '@type': 'Brand', name: SEO_STORE.name },
          offers: {
            '@type': 'Offer',
            url,
            priceCurrency: 'INR',
            price: priceInr,
            availability: 'https://schema.org/InStock',
            seller: { '@type': 'Organization', name: SEO_STORE.name },
          },
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
            { '@type': 'ListItem', position: 2, name: product.categoryName, item: `${baseUrl}/category/${product.categorySlug}` },
            { '@type': 'ListItem', position: 3, name: product.title, item: url },
          ],
        },
      ],
    };
  }

  if (route.page === 'products' && route.categorySlug) {
    const category = categories.find((c) => c.slug === route.categorySlug);
    if (!category) {
      return {
        title: 'Category Not Found (404) – NEToday Digital Store',
        description: 'The requested exam category does not exist on NEToday Digital Store.',
        canonicalUrl: null,
        robots: 'noindex, nofollow',
        ogType: 'website',
        ogImage: defaultOgImage,
        httpStatus: 404,
        jsonLd: [organizationLd],
      };
    }

    const url = `${baseUrl}/category/${encodeURIComponent(category.slug)}`;
    const catProducts = products.filter((p) => p.categoryId === category.id);

    return {
      title: `${category.name} Study Materials & PDFs – NEToday Store`,
      description: `${category.description} Browse syllabus-aligned PDFs, guides, and exam resources at NEToday Digital Store.`,
      canonicalUrl: url,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: `${category.name} – ${SEO_STORE.name}`,
          description: category.description,
          url,
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: catProducts.length,
            itemListElement: catProducts.map((p, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: p.title,
              url: `${baseUrl}/product/${p.slug}`,
            })),
          },
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
            { '@type': 'ListItem', position: 2, name: 'Categories', item: `${baseUrl}/categories` },
            { '@type': 'ListItem', position: 3, name: category.name, item: url },
          ],
        },
      ],
    };
  }

  if (route.page === 'products') {
    const path = routeToPath(route);
    const metaMap = {
      bundles: {
        title: 'Exam Study Bundles & Value Packs – NEToday Digital Store',
        desc: 'Save on curated Tripura & Northeast India competitive exam PDF bundles combining GK MCQ banks, recruitment guides, and resume templates.',
      },
      free: {
        title: 'Free Exam Guides & Study Planners – NEToday Digital Store',
        desc: 'Download complimentary competitive exam syllabus checklists, revision calendars, and sample PDF study materials from NEToday Digital Store.',
      },
      bestsellers: {
        title: 'Bestselling Exam Guides & MCQs – NEToday Digital Store',
        desc: 'Explore the most popular Tripura GK MCQ packs, LDC & UDC guides, banking prep books, and resume templates on NEToday Digital Store.',
      },
      featured: {
        title: 'Featured Digital Study Editions – NEToday Digital Store',
        desc: 'Hand-picked competitive exam preparation PDFs, mock booklets, and career templates published by NEToday Digital Store.',
      },
      all: {
        title: 'All Digital Study Editions – NEToday Digital Store',
        desc: 'Browse the complete catalogue of competitive exam guides, Tripura GK MCQs, mock tests, and ATS resume templates with instant PDF delivery.',
      },
    };
    const key = route.filter && route.filter in metaMap ? (route.filter as keyof typeof metaMap) : 'all';
    const url = `${baseUrl}${path}`;
    return {
      title: metaMap[key].title,
      description: metaMap[key].desc,
      canonicalUrl: url,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: metaMap[key].title,
          url,
          description: metaMap[key].desc,
        },
      ],
    };
  }

  if (route.page === 'categories') {
    const url = `${baseUrl}/categories`;
    return {
      title: 'Exam Categories & Study Tracks – NEToday Digital Store',
      description: 'Browse 20 organized exam categories including TPSC, JRBT, LDC & UDC, Tripura GK, Banking, SSC, Railway, Teaching, and Resume Templates.',
      canonicalUrl: url,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Exam Categories',
          url,
          mainEntity: {
            '@type': 'ItemList',
            itemListElement: categories.map((c, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: c.name,
              url: `${baseUrl}/category/${c.slug}`,
            })),
          },
        },
      ],
    };
  }

  if (route.page === 'blog') {
    if (route.slug) {
      const post = blogArticles.find((a) => a.slug === route.slug);
      if (!post) {
        return {
          title: 'Article Not Found (404) – NEToday Digital Store',
          description: 'The requested Study Journal article could not be found.',
          canonicalUrl: null,
          robots: 'noindex, nofollow',
          ogType: 'website',
          ogImage: defaultOgImage,
          httpStatus: 404,
          jsonLd: [organizationLd],
        };
      }
      const url = `${baseUrl}/blog/${encodeURIComponent(post.slug)}`;
      return {
        title: `${post.title} – NEToday Study Journal`,
        description: post.excerpt,
        canonicalUrl: url,
        robots: 'index, follow',
        ogType: 'article',
        ogImage: defaultOgImage,
        httpStatus: 200,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'BlogPosting',
            headline: post.title,
            description: post.excerpt,
            datePublished: post.publishedAt,
            author: { '@type': 'Organization', name: SEO_STORE.name },
            publisher: { '@type': 'Organization', name: SEO_STORE.parentCompany },
            mainEntityOfPage: url,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
              { '@type': 'ListItem', position: 2, name: 'Study Journal', item: `${baseUrl}/blog` },
              { '@type': 'ListItem', position: 3, name: post.title, item: url },
            ],
          },
        ],
      };
    }

    const url = `${baseUrl}/blog`;
    return {
      title: 'Study Journal & Exam Strategy Blog – NEToday Store',
      description: 'Read practical exam study plans, ATS resume checklists, and digital delivery guides from NEToday Digital Store.',
      canonicalUrl: url,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [organizationLd],
    };
  }

  if (route.page === 'mock-tests') {
    const publishedTests = (catalog?.mockTests ?? INITIAL_MOCK_TESTS).filter((t) => t.published);
    const url = `${baseUrl}/mock-tests`;
    return {
      title: 'Free Online Mock Tests & Practice Quizzes – NEToday Store',
      description:
        'Attempt free timed mock tests for Tripura GK, LDC & UDC, JRBT Group D, Banking, and SSC with instant scoring, negative marking, and detailed explanations.',
      canonicalUrl: url,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Free Online Mock Tests',
          url,
          description: 'Timed exam practice tests with instant answer explanations.',
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: publishedTests.length,
            itemListElement: publishedTests.map((t, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: t.title,
              url: `${baseUrl}/mock-test/${encodeURIComponent(t.slug)}`,
            })),
          },
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
            { '@type': 'ListItem', position: 2, name: 'Mock Tests', item: url },
          ],
        },
      ],
    };
  }

  if (route.page === 'mock-test') {
    const test = (catalog?.mockTests ?? INITIAL_MOCK_TESTS).find((t) => t.slug === route.slug && t.published);
    if (!test) {
      const validSlug = /^[a-z0-9][a-z0-9-]{1,120}$/.test(route.slug);
      if (validSlug) {
        return {
          title: 'CBT Mock Test – NEToday Digital Store',
          description: 'Take verified server-timed online CBT mock tests on NEToday Digital Store.',
          canonicalUrl: `${baseUrl}/mock-test/${encodeURIComponent(route.slug)}`,
          robots: 'index, follow',
          ogType: 'website',
          ogImage: defaultOgImage,
          httpStatus: 200,
          jsonLd: [organizationLd],
        };
      }
      return {
        title: 'Mock Test Not Found (404) – NEToday Digital Store',
        description: 'The requested online mock test could not be found.',
        canonicalUrl: null,
        robots: 'noindex, nofollow',
        ogType: 'website',
        ogImage: defaultOgImage,
        httpStatus: 404,
        jsonLd: [organizationLd],
      };
    }
    const url = `${baseUrl}/mock-test/${encodeURIComponent(test.slug)}`;
    return {
      title: `${test.title} (${test.questions.length} MCQs) – NEToday Store`,
      description: test.description,
      canonicalUrl: url,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'Quiz',
          name: test.title,
          description: test.description,
          educationalLevel: test.examCategory,
          inLanguage: test.language,
          numberOfQuestions: test.questions.length,
          timeRequired: `PT${test.durationMinutes}M`,
          isAccessibleForFree: test.isFree,
          url,
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
            { '@type': 'ListItem', position: 2, name: 'Mock Tests', item: `${baseUrl}/mock-tests` },
            { '@type': 'ListItem', position: 3, name: test.title, item: url },
          ],
        },
      ],
    };
  }

  if (route.page === 'policy') {
    const policy = SEO_POLICIES.find((p) => p.type === route.type);
    if (!policy) {
      return {
        title: 'Policy Not Found (404) – NEToday Digital Store',
        description: 'The requested policy page could not be found.',
        canonicalUrl: null,
        robots: 'noindex, nofollow',
        ogType: 'website',
        ogImage: defaultOgImage,
        httpStatus: 404,
        jsonLd: [organizationLd],
      };
    }
    const url = `${baseUrl}${POLICY_PATH_MAP[policy.type]}`;
    return {
      title: `${policy.title} – NEToday Digital Store`,
      description: policy.metaDescription,
      canonicalUrl: url,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [organizationLd],
    };
  }

  if (route.page === 'about') {
    return {
      title: 'About NEToday Digital Store – BorokFy Technologies',
      description: 'Learn about NEToday Digital Store, operated by BorokFy Technologies in Agartala, Tripura to deliver verified exam study guides.',
      canonicalUrl: `${baseUrl}/about`,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [organizationLd],
    };
  }

  if (route.page === 'contact') {
    return {
      title: 'Contact Us – NEToday Digital Store Support',
      description: 'Reach NEToday Digital Store and BorokFy Technologies in Agartala, Tripura for order inquiries, download resets, and reader support.',
      canonicalUrl: `${baseUrl}/contact`,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [organizationLd],
    };
  }

  if (route.page === 'help') {
    return {
      title: 'Help Centre & Support – NEToday Digital Store',
      description: 'Get instant answers to download, Razorpay payment, and refund questions or submit a support ticket to the NEToday team.',
      canonicalUrl: `${baseUrl}/help`,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: (catalog?.faqs ?? SEO_FAQS).map((faq) => ({
            '@type': 'Question',
            name: faq.q,
            acceptedAnswer: { '@type': 'Answer', text: faq.a },
          })),
        },
      ],
    };
  }

  if (route.page === 'verify-order') {
    return {
      title: 'Verify Order Status – NEToday Digital Store',
      description: 'Verify the payment status of your NEToday Digital Store order ID securely without exposing personal customer data.',
      canonicalUrl: `${baseUrl}/verify-order`,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [organizationLd],
    };
  }

  // Non-indexable private/utility/transactional routes
  if (route.page === 'search') {
    const q = route.query.trim();
    return {
      title: q ? `Search: ${q} – NEToday Digital Store` : 'Search Study Materials – NEToday Digital Store',
      description: 'Search Tripura GK, JRBT, LDC & UDC, Banking, and Resume Templates across the NEToday Digital Store catalogue.',
      canonicalUrl: `${baseUrl}/search`,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [],
    };
  }

  if (route.page === 'cart') {
    return {
      title: 'Shopping Bag – NEToday Digital Store',
      description: 'Review your selected digital study materials before proceeding to secure Razorpay checkout.',
      canonicalUrl: `${baseUrl}/cart`,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [],
    };
  }

  if (route.page === 'checkout') {
    return {
      title: 'Secure Checkout – NEToday Digital Store',
      description: 'Complete your server-validated INR order for instant private PDF delivery.',
      canonicalUrl: `${baseUrl}/checkout`,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [],
    };
  }

  if (route.page === 'payment-status') {
    return {
      title: 'Order & Payment Status – NEToday Digital Store',
      description: 'View payment verification status and download links for your NEToday Digital Store order.',
      canonicalUrl: null,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [],
    };
  }

  if (route.page === 'login' || route.page === 'register' || route.page === 'forgot-password') {
    const titles = {
      login: 'Sign In – NEToday Digital Store',
      register: 'Create Account – NEToday Digital Store',
      'forgot-password': 'Reset Password – NEToday Digital Store',
    };
    return {
      title: titles[route.page],
      description: 'Sign in or register to access your purchased NEToday Digital Store library and invoices.',
      canonicalUrl: `${baseUrl}/${route.page}`,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [],
    };
  }

  if (route.page === 'dashboard') {
    return {
      title: 'My Library & Account – NEToday Digital Store',
      description: 'Access your purchased study PDFs, invoices, wishlist, and support tickets.',
      canonicalUrl: `${baseUrl}/dashboard`,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [],
    };
  }

  if (route.page === 'admin') {
    return {
      title: 'Admin Console – NEToday Digital Store',
      description: 'Internal store management dashboard.',
      canonicalUrl: null,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage: defaultOgImage,
      httpStatus: 200,
      jsonLd: [],
    };
  }

  // Fallback: 404 Not Found
  return {
    title: 'Page Not Found (404) – NEToday Store',
    description: 'The page you requested could not be found on NEToday Store.',
    canonicalUrl: null,
    robots: 'noindex, nofollow',
    ogType: 'website',
    ogImage: defaultOgImage,
    httpStatus: 404,
    jsonLd: [organizationLd],
  };
}

/**
 * Metadata for permanently removed (HTTP 410 Gone) resources.
 */
export function getGoneSeoMeta(rawBaseUrl?: string): RouteSeoMeta {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  return {
    title: 'Content Permanently Removed (410) – NEToday Store',
    description: 'This resource has been permanently removed from the NEToday Store catalogue.',
    canonicalUrl: null,
    robots: 'noindex, nofollow',
    ogType: 'website',
    ogImage: toAbsoluteUrl(baseUrl, SEO_STORE.defaultOgImage),
    httpStatus: 410,
    jsonLd: [],
  };
}

/**
 * Generate a dynamic XML sitemap covering every published public page,
 * product, category, blog article, and legal policy.
 */
export function generateSitemapXml(rawBaseUrl?: string, catalog?: SeoCatalogSource): string {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  const products = (catalog?.products ?? SEO_PRODUCTS).filter((p) => p.status === 'published');
  const categories = (catalog?.categories ?? SEO_CATEGORIES).filter((c) => c.status === 'active');
  const blogArticles = catalog?.blogArticles ?? SEO_BLOG_ARTICLES;
  const today = new Date().toISOString().slice(0, 10);

  interface SitemapEntry {
    loc: string;
    lastmod?: string;
    changefreq: 'daily' | 'weekly' | 'monthly' | 'yearly';
    priority: string;
  }

  const entries: SitemapEntry[] = [
    { loc: `${baseUrl}/`, lastmod: today, changefreq: 'daily', priority: '1.0' },
    { loc: `${baseUrl}/products`, lastmod: today, changefreq: 'daily', priority: '0.9' },
    { loc: `${baseUrl}/categories`, lastmod: today, changefreq: 'weekly', priority: '0.8' },
    { loc: `${baseUrl}/bundles`, lastmod: today, changefreq: 'weekly', priority: '0.8' },
    { loc: `${baseUrl}/free-resources`, lastmod: today, changefreq: 'weekly', priority: '0.8' },
    { loc: `${baseUrl}/mock-tests`, lastmod: today, changefreq: 'weekly', priority: '0.9' },
    { loc: `${baseUrl}/bestsellers`, lastmod: today, changefreq: 'weekly', priority: '0.7' },
    { loc: `${baseUrl}/featured`, lastmod: today, changefreq: 'weekly', priority: '0.7' },
    { loc: `${baseUrl}/blog`, lastmod: today, changefreq: 'weekly', priority: '0.7' },
    { loc: `${baseUrl}/about`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${baseUrl}/help`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${baseUrl}/contact`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${baseUrl}/verify-order`, changefreq: 'monthly', priority: '0.4' },
    ...SEO_POLICIES.map((pol) => ({
      loc: `${baseUrl}/${pol.slug}`,
      changefreq: 'yearly' as const,
      priority: '0.3',
    })),
    ...categories.map((cat) => ({
      loc: `${baseUrl}/category/${encodeURIComponent(cat.slug)}`,
      lastmod: today,
      changefreq: 'weekly' as const,
      priority: '0.8',
    })),
    ...products.map((prod) => ({
      loc: `${baseUrl}/product/${encodeURIComponent(prod.slug)}`,
      lastmod: prod.lastUpdated || today,
      changefreq: 'weekly' as const,
      priority: '0.9',
    })),
    ...blogArticles.map((art) => ({
      loc: `${baseUrl}/blog/${encodeURIComponent(art.slug)}`,
      lastmod: art.publishedAt || today,
      changefreq: 'monthly' as const,
      priority: '0.7',
    })),
    ...INITIAL_MOCK_TESTS.filter((t) => t.published).map((t) => ({
      loc: `${baseUrl}/mock-test/${encodeURIComponent(t.slug)}`,
      lastmod: t.updatedAt || today,
      changefreq: 'weekly' as const,
      priority: '0.8',
    })),
  ];

  // Deduplicate by loc just in case
  const seen = new Set<string>();
  const unique = entries.filter((e) => {
    if (seen.has(e.loc)) return false;
    seen.add(e.loc);
    return true;
  });

  const urlNodes = unique
    .map((e) => {
      const lastmod = e.lastmod ? `<lastmod>${escapeXml(e.lastmod)}</lastmod>` : '';
      return `  <url><loc>${escapeXml(e.loc)}</loc>${lastmod}<changefreq>${e.changefreq}</changefreq><priority>${e.priority}</priority></url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes}\n</urlset>`;
}

export type SeoSitemapKind = 'products' | 'categories' | 'exams' | 'pages' | 'posts';

export interface SplitSitemapInput {
  products: Array<{ slug: string; lastmod?: string }>;
  categories: Array<{ slug: string; lastmod?: string }>;
  exams: Array<{ slug: string; lastmod?: string }>;
  cmsPages?: Array<{ slug: string; lastmod?: string }>;
  posts: Array<{ slug: string; lastmod?: string }>;
}

export function generateSitemapIndexXml(rawBaseUrl?: string): string {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  const today = new Date().toISOString().slice(0, 10);
  const parts: SeoSitemapKind[] = ['products', 'categories', 'exams', 'pages', 'posts'];
  const items = parts
    .map((p) => `  <sitemap><loc>${escapeXml(`${baseUrl}/sitemap-${p}.xml`)}</loc><lastmod>${today}</lastmod></sitemap>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</sitemapindex>`;
}

export function generateSubSitemapXml(
  rawBaseUrl: string | undefined,
  kind: SeoSitemapKind,
  input: SplitSitemapInput
): string {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  const today = new Date().toISOString().slice(0, 10);
  const entries: Array<{ loc: string; lastmod?: string; changefreq: string; priority: string }> = [];

  if (kind === 'products') {
    for (const p of input.products.slice(0, 50_000)) {
      entries.push({ loc: `${baseUrl}/product/${encodeURIComponent(p.slug)}`, lastmod: p.lastmod || today, changefreq: 'weekly', priority: '0.9' });
    }
  } else if (kind === 'categories') {
    for (const c of input.categories.slice(0, 50_000)) {
      entries.push({ loc: `${baseUrl}/category/${encodeURIComponent(c.slug)}`, lastmod: c.lastmod || today, changefreq: 'weekly', priority: '0.8' });
    }
  } else if (kind === 'exams') {
    for (const e of input.exams.slice(0, 50_000)) {
      entries.push({ loc: `${baseUrl}/mock-test/${encodeURIComponent(e.slug)}`, lastmod: e.lastmod || today, changefreq: 'weekly', priority: '0.8' });
    }
  } else if (kind === 'posts') {
    for (const post of input.posts.slice(0, 50_000)) {
      entries.push({ loc: `${baseUrl}/blog/${encodeURIComponent(post.slug)}`, lastmod: post.lastmod || today, changefreq: 'monthly', priority: '0.7' });
    }
  } else {
    const staticPages = [
      { path: '/', priority: '1.0', changefreq: 'daily' },
      { path: '/products', priority: '0.9', changefreq: 'daily' },
      { path: '/categories', priority: '0.8', changefreq: 'weekly' },
      { path: '/bundles', priority: '0.8', changefreq: 'weekly' },
      { path: '/free-resources', priority: '0.8', changefreq: 'weekly' },
      { path: '/mock-tests', priority: '0.9', changefreq: 'weekly' },
      { path: '/bestsellers', priority: '0.7', changefreq: 'weekly' },
      { path: '/featured', priority: '0.7', changefreq: 'weekly' },
      { path: '/blog', priority: '0.7', changefreq: 'weekly' },
      { path: '/about', priority: '0.5', changefreq: 'monthly' },
      { path: '/help', priority: '0.5', changefreq: 'monthly' },
      { path: '/contact', priority: '0.5', changefreq: 'monthly' },
      { path: '/verify-order', priority: '0.4', changefreq: 'monthly' },
      ...SEO_POLICIES.map((pol) => ({ path: `/${pol.slug}`, priority: '0.3', changefreq: 'yearly' })),
    ];
    for (const pg of staticPages) {
      entries.push({ loc: `${baseUrl}${pg.path}`, lastmod: today, changefreq: pg.changefreq, priority: pg.priority });
    }
    for (const cp of input.cmsPages || []) {
      entries.push({ loc: `${baseUrl}/${encodeURIComponent(cp.slug)}`, lastmod: cp.lastmod || today, changefreq: 'monthly', priority: '0.6' });
    }
  }

  const seen = new Set<string>();
  const unique = entries.filter((e) => {
    if (seen.has(e.loc)) return false;
    seen.add(e.loc);
    return true;
  });

  const urlNodes = unique
    .map((e) => `  <url><loc>${escapeXml(e.loc)}</loc>${e.lastmod ? `<lastmod>${escapeXml(e.lastmod)}</lastmod>` : ''}<changefreq>${e.changefreq}</changefreq><priority>${e.priority}</priority></url>`)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes}\n</urlset>`;
}

export function generateRobotsTxt(rawBaseUrl?: string): string {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  return [
    '# NETDigital Robots.txt',
    '# NOTE: robots.txt guides crawlers; it does NOT secure private files or admin pages.',
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /dashboard',
    'Disallow: /cart',
    'Disallow: /checkout',
    'Disallow: /payment-status',
    'Disallow: /login',
    'Disallow: /register',
    'Disallow: /forgot-password',
    'Disallow: /search',
    'Disallow: /api/',
    'Disallow: /private/',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

/**
 * Helper to format head SEO tags string for SSR injection.
 */
export function buildSeoHeadTags(meta: RouteSeoMeta, gscVerificationMeta?: string): string {
  const lines = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="robots" content="${escapeHtml(meta.robots)}" />`,
  ];
  if (gscVerificationMeta && gscVerificationMeta.trim()) {
    lines.push(`<meta name="google-site-verification" content="${escapeHtml(gscVerificationMeta.trim())}" />`);
  }
  if (meta.canonicalUrl) {
    lines.push(`<link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />`);
    lines.push(`<meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />`);
  }
  lines.push(
    `<meta property="og:type" content="${escapeHtml(meta.ogType)}" />`,
    `<meta property="og:site_name" content="${escapeHtml(SEO_STORE.name)}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:image" content="${escapeHtml(meta.ogImage)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(meta.ogImage)}" />`
  );
  for (const ld of meta.jsonLd) {
    const safeJson = JSON.stringify(ld).replace(/</g, '\\u003c');
    lines.push(`<script type="application/ld+json" data-seo-ld="true">${safeJson}</script>`);
  }
  return lines.join('\n    ');
}

/**
 * Used by SSR HTML body rendering to keep product pricing display consistent.
 */
export { formatSeoINR };
