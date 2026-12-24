import type { AppRoute } from '../types/store.ts';
import { SEO_CATEGORIES, SEO_POLICIES, SEO_PRODUCTS } from './seoCatalog.ts';
import { INITIAL_MOCK_TESTS } from '../data/mockTests.ts';

export type PolicyType = 'privacy' | 'terms' | 'refund' | 'delivery' | 'copyright' | 'cookie' | 'grievance';
export type DashboardTab = 'overview' | 'exams' | 'orders' | 'downloads' | 'memberships' | 'notifications' | 'wishlist' | 'profile' | 'support';

export const POLICY_PATH_MAP: Record<PolicyType, string> = {
  privacy: '/privacy-policy',
  terms: '/terms-and-conditions',
  refund: '/refund-policy',
  delivery: '/delivery-policy',
  copyright: '/copyright-policy',
  cookie: '/cookie-policy',
  grievance: '/grievance-policy',
};

const POLICY_SLUG_TO_TYPE: Record<string, PolicyType> = {
  'privacy-policy': 'privacy',
  'terms-and-conditions': 'terms',
  'refund-policy': 'refund',
  'delivery-policy': 'delivery',
  'copyright-policy': 'copyright',
  'cookie-policy': 'cookie',
  'grievance-policy': 'grievance',
};

const DASHBOARD_TABS: DashboardTab[] = ['overview', 'exams', 'orders', 'downloads', 'memberships', 'notifications', 'wishlist', 'profile', 'support'];

/**
 * Permanent 301 redirect mappings for changed or legacy product slugs.
 * Runtime / Supabase redirects can also override or extend this map.
 */
export const PRODUCT_SLUG_REDIRECTS: Record<string, string> = {
  'tripura-gk-mcq-bank': 'tripura-gk-500-mcqs',
  'tripura-gk-500': 'tripura-gk-500-mcqs',
  'tripura-ldc-guide': 'tripura-ldc-udc-exam-guide',
  'ldc-udc-exam-guide': 'tripura-ldc-udc-exam-guide',
  'jrbt-group-d-guide': 'jrbt-group-d-preparation-guide',
  'banking-exam-guide': 'ibps-sbi-banking-exam-guide',
  'resume-template-bundle': 'professional-resume-template-bundle',
  'tripura-exam-mega-bundle': 'tripura-competitive-exam-mega-bundle',
  'free-revision-planner': 'free-exam-syllabus-revision-planner',
};

/**
 * Permanent 301 redirect mappings for changed or legacy category slugs.
 */
export const CATEGORY_SLUG_REDIRECTS: Record<string, string> = {
  'tripura-gk': 'tripura-general-knowledge',
  'ldc-udc': 'ldc-and-udc',
  'tripura-gov-exams': 'tripura-government-exams',
  'banking': 'banking-exams',
  'ssc': 'ssc-exams',
  'railway': 'railway-exams',
  'teaching': 'teaching-exams',
  'resumes': 'resume-templates',
  'free': 'free-resources',
};

/**
 * Permanently removed (HTTP 410 Gone) paths.
 * Dynamic 410 rules can also be registered at runtime via /api/seo/redirects.
 */
export const GONE_PATHS: string[] = [
  '/legacy-sample-removed',
  '/product/discontinued-2022-guide',
];

export function isRouteGone(pathname: string, customGonePaths?: Set<string> | string[]): boolean {
  let clean = pathname.replace(/\/{2,}/g, '/');
  if (clean.length > 1 && clean.endsWith('/')) clean = clean.slice(0, -1);
  const lower = clean.toLowerCase();
  if (GONE_PATHS.includes(lower)) return true;
  if (!customGonePaths) return false;
  if (customGonePaths instanceof Set) return customGonePaths.has(lower);
  return customGonePaths.includes(lower);
}

/**
 * Detect non-production preview/dev hosts so responses emit X-Robots-Tag: noindex, nofollow
 * while store.netoday.in remains indexable.
 */
export function isPreviewHost(hostname: string): boolean {
  const host = (hostname || '').toLowerCase().split(':')[0];
  if (!host) return false;
  if (host === 'shop.netoday.in' || host === 'store.netoday.in' || host === 'netoday.in') return false;
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('ais-dev-') ||
    host.startsWith('ais-pre-') ||
    host.endsWith('.workers.dev') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.run.app')
  );
}

/**
 * Static legacy path redirects (always 301 permanent).
 */
export const LEGACY_PATH_REDIRECTS: Record<string, string> = {
  '/shop': '/products',
  '/catalogue': '/products',
  '/catalog': '/products',
  '/store': '/products',
  '/free-samples': '/free-resources',
  '/free': '/free-resources',
  '/products/bundles': '/bundles',
  '/products/free': '/free-resources',
  '/products/bestsellers': '/bestsellers',
  '/products/featured': '/featured',
  '/help-centre': '/help',
  '/help-center': '/help',
  '/support': '/help',
  '/contact-us': '/contact',
  '/about-us': '/about',
  '/privacy': '/privacy-policy',
  '/terms': '/terms-and-conditions',
  '/refund': '/refund-policy',
  '/delivery': '/delivery-policy',
  '/copyright': '/copyright-policy',
  '/cookie': '/cookie-policy',
  '/grievance': '/grievance-policy',
  '/policy/privacy': '/privacy-policy',
  '/policy/terms': '/terms-and-conditions',
  '/policy/refund': '/refund-policy',
  '/policy/delivery': '/delivery-policy',
  '/policy/copyright': '/copyright-policy',
  '/policy/cookie': '/cookie-policy',
  '/policy/grievance': '/grievance-policy',
  '/sign-in': '/login',
  '/signin': '/login',
  '/signup': '/register',
  '/sign-up': '/register',
  '/account': '/dashboard',
  '/my-downloads': '/dashboard/downloads',
  '/my-orders': '/dashboard/orders',
  '/mock-test': '/mock-tests',
  '/tests': '/mock-tests',
  '/practice-tests': '/mock-tests',
};

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Convert an AppRoute object into its clean, canonical URL path (+ query if search).
 */
export function routeToPath(route: AppRoute): string {
  switch (route.page) {
    case 'home':
      return '/';
    case 'products': {
      if (route.categorySlug) return `/category/${encodeURIComponent(route.categorySlug)}`;
      if (route.filter === 'bundles') return '/bundles';
      if (route.filter === 'free') return '/free-resources';
      if (route.filter === 'bestsellers') return '/bestsellers';
      if (route.filter === 'featured') return '/featured';
      return '/products';
    }
    case 'categories':
      return '/categories';
    case 'product':
      return `/product/${encodeURIComponent(route.slug)}`;
    case 'search': {
      const q = route.query.trim();
      return q ? `/search?q=${encodeURIComponent(q)}` : '/search';
    }
    case 'cart':
      return '/cart';
    case 'checkout':
      return '/checkout';
    case 'payment-status':
      return route.orderId ? `/payment-status/${encodeURIComponent(route.orderId)}` : '/payment-status';
    case 'login':
      return '/login';
    case 'register':
      return '/register';
    case 'forgot-password':
      return '/forgot-password';
    case 'dashboard':
      return route.tab && route.tab !== 'overview' ? `/dashboard/${route.tab}` : '/dashboard';
    case 'verify-order':
      return '/verify-order';
    case 'help':
      return '/help';
    case 'contact':
      return '/contact';
    case 'about':
      return '/about';
    case 'blog':
      return route.slug ? `/blog/${encodeURIComponent(route.slug)}` : '/blog';
    case 'mock-tests':
      return '/mock-tests';
    case 'mock-test':
      return `/mock-test/${encodeURIComponent(route.slug)}`;
    case 'policy':
      return POLICY_PATH_MAP[route.type];
    case 'cms-page':
      return `/${encodeURIComponent(route.slug)}`;
    case 'admin':
      return route.section && route.section !== 'overview'
        ? `/admin/${encodeURIComponent(route.section)}`
        : '/admin';
    case 'not-found':
      return route.path || '/404';
    default:
      return '/';
  }
}

/**
 * Resolve permanent 301 redirects for trailing slashes, legacy aliases,
 * PWA query shortcuts, and changed product/category slugs.
 */
export function resolveRedirect(
  pathname: string,
  search = '',
  customProductRedirects?: Record<string, string>,
  customCategoryRedirects?: Record<string, string>,
  knownProductSlugs?: Set<string>
): string | null {
  // Legacy PWA shortcut query parameter (/?route=shop etc.)
  if (pathname === '/' && search) {
    const params = new URLSearchParams(search);
    const legacyRoute = params.get('route')?.toLowerCase();
    if (legacyRoute === 'shop' || legacyRoute === 'products') return '/products';
    if (legacyRoute === 'search') return '/search';
    if (legacyRoute === 'dashboard') return '/dashboard';
    if (legacyRoute === 'categories') return '/categories';
  }

  // Collapse duplicate slashes & strip trailing slash (except root '/')
  let clean = pathname.replace(/\/{2,}/g, '/');
  if (clean.length > 1 && clean.endsWith('/')) {
    clean = clean.slice(0, -1);
    const lowerClean = clean.toLowerCase();
    const mapped = LEGACY_PATH_REDIRECTS[lowerClean];
    return `${mapped || clean}${search}`;
  }

  const lower = clean.toLowerCase();

  // Direct legacy path alias
  if (LEGACY_PATH_REDIRECTS[lower]) {
    return `${LEGACY_PATH_REDIRECTS[lower]}${search}`;
  }

  // /products/:slug -> 301 to /product/:slug (if known product or redirected slug)
  const productsSlugMatch = lower.match(/^\/products\/([^/]+)$/);
  if (productsSlugMatch) {
    const slug = safeDecode(productsSlugMatch[1]);
    const prodRedirects = { ...PRODUCT_SLUG_REDIRECTS, ...(customProductRedirects || {}) };
    if (prodRedirects[slug]) return `/product/${prodRedirects[slug]}${search}`;
    const existsInSeed = SEO_PRODUCTS.some((p) => p.slug === slug);
    if (existsInSeed || knownProductSlugs?.has(slug)) {
      return `/product/${slug}${search}`;
    }
  }

  // Changed product slug redirect: /product/:old -> 301 to /product/:new
  const productMatch = lower.match(/^\/product\/([^/]+)$/);
  if (productMatch) {
    const slug = safeDecode(productMatch[1]);
    const prodRedirects = { ...PRODUCT_SLUG_REDIRECTS, ...(customProductRedirects || {}) };
    if (prodRedirects[slug] && prodRedirects[slug] !== slug) {
      return `/product/${prodRedirects[slug]}${search}`;
    }
  }

  // /categories/:slug -> 301 to /category/:slug
  const categoriesSlugMatch = lower.match(/^\/categories\/([^/]+)$/);
  if (categoriesSlugMatch) {
    const slug = safeDecode(categoriesSlugMatch[1]);
    const catRedirects = { ...CATEGORY_SLUG_REDIRECTS, ...(customCategoryRedirects || {}) };
    const target = catRedirects[slug] || slug;
    return `/category/${target}${search}`;
  }

  // Changed category slug redirect: /category/:old -> 301 to /category/:new
  const categoryMatch = lower.match(/^\/category\/([^/]+)$/);
  if (categoryMatch) {
    const slug = safeDecode(categoryMatch[1]);
    const catRedirects = { ...CATEGORY_SLUG_REDIRECTS, ...(customCategoryRedirects || {}) };
    if (catRedirects[slug] && catRedirects[slug] !== slug) {
      return `/category/${catRedirects[slug]}${search}`;
    }
  }

  // Normalize uppercase public static paths to lowercase
  if (clean !== lower && !lower.startsWith('/payment-status/')) {
    const parsed = parsePathToRoute(lower, search);
    if (parsed.page !== 'not-found') {
      return `${lower}${search}`;
    }
  }

  return null;
}

/**
 * Parse a URL pathname + search string into a strongly-typed AppRoute.
 * Returns `{ page: 'not-found', path }` for unknown routes instead of redirecting to home.
 */
export function parsePathToRoute(pathname: string, search = ''): AppRoute {
  let clean = pathname.replace(/\/{2,}/g, '/');
  if (clean.length > 1 && clean.endsWith('/')) clean = clean.slice(0, -1);
  if (!clean || clean === '/') return { page: 'home' };

  const lower = clean.toLowerCase();
  const params = new URLSearchParams(search);

  if (lower === '/products') {
    const filterParam = params.get('filter');
    const categoryParam = params.get('category');
    if (categoryParam) return { page: 'products', categorySlug: categoryParam };
    if (filterParam === 'bundles' || filterParam === 'free' || filterParam === 'bestsellers' || filterParam === 'featured' || filterParam === 'latest') {
      return { page: 'products', filter: filterParam };
    }
    return { page: 'products' };
  }
  if (lower === '/bundles') return { page: 'products', filter: 'bundles' };
  if (lower === '/free-resources') return { page: 'products', filter: 'free' };
  if (lower === '/bestsellers') return { page: 'products', filter: 'bestsellers' };
  if (lower === '/featured') return { page: 'products', filter: 'featured' };
  if (lower === '/categories') return { page: 'categories' };

  const categoryMatch = clean.match(/^\/category\/([^/]+)$/i);
  if (categoryMatch) {
    return { page: 'products', categorySlug: safeDecode(categoryMatch[1]).toLowerCase() };
  }

  const productMatch = clean.match(/^\/product\/([^/]+)$/i);
  if (productMatch) {
    return { page: 'product', slug: safeDecode(productMatch[1]).toLowerCase() };
  }

  if (lower === '/search') {
    return { page: 'search', query: params.get('q') || '' };
  }
  if (lower === '/cart') return { page: 'cart' };
  if (lower === '/checkout') return { page: 'checkout' };

  if (lower === '/payment-status') return { page: 'payment-status' };
  const paymentMatch = clean.match(/^\/payment-status\/([^/]+)$/i);
  if (paymentMatch) {
    return { page: 'payment-status', orderId: safeDecode(paymentMatch[1]) };
  }

  if (lower === '/login') return { page: 'login' };
  if (lower === '/register') return { page: 'register' };
  if (lower === '/forgot-password') return { page: 'forgot-password' };

  if (lower === '/dashboard') return { page: 'dashboard', tab: 'overview' };
  const dashMatch = clean.match(/^\/dashboard\/([^/]+)$/i);
  if (dashMatch) {
    const tab = safeDecode(dashMatch[1]).toLowerCase() as DashboardTab;
    if (DASHBOARD_TABS.includes(tab)) return { page: 'dashboard', tab };
    return { page: 'not-found', path: clean };
  }

  if (lower === '/verify-order') return { page: 'verify-order' };
  if (lower === '/help') return { page: 'help' };
  if (lower === '/contact') return { page: 'contact' };
  if (lower === '/about') return { page: 'about' };

  if (lower === '/blog') return { page: 'blog' };
  const blogMatch = clean.match(/^\/blog\/([^/]+)$/i);
  if (blogMatch) {
    return { page: 'blog', slug: safeDecode(blogMatch[1]).toLowerCase() };
  }

  if (lower === '/mock-tests') return { page: 'mock-tests' };
  const mockTestMatch = clean.match(/^\/mock-test\/([^/]+)$/i);
  if (mockTestMatch) {
    return { page: 'mock-test', slug: safeDecode(mockTestMatch[1]).toLowerCase() };
  }

  const policyType = POLICY_SLUG_TO_TYPE[lower.slice(1)];
  if (policyType) return { page: 'policy', type: policyType };

  if (lower === '/admin') return { page: 'admin', section: 'overview' };
  const adminMatch = clean.match(/^\/admin\/([^/]+)$/i);
  if (adminMatch) {
    return { page: 'admin', section: safeDecode(adminMatch[1]).toLowerCase() };
  }

  const cmsPrefixed = clean.match(/^\/p\/([^/]+)$/i);
  if (cmsPrefixed) {
    return { page: 'cms-page', slug: safeDecode(cmsPrefixed[1]).toLowerCase() };
  }

  return { page: 'not-found', path: clean };
}

/**
 * Validate whether a parsed route exists in the published catalog (for HTTP 404 detection).
 */
export function isRoutePublished(
  route: AppRoute,
  products = SEO_PRODUCTS,
  categories = SEO_CATEGORIES
): boolean {
  if (route.page === 'not-found') return false;
  if (route.page === 'product') {
    return products.some((p) => p.slug === route.slug && p.status === 'published');
  }
  if (route.page === 'products' && route.categorySlug) {
    return categories.some((c) => c.slug === route.categorySlug && c.status === 'active');
  }
  if (route.page === 'mock-test') {
    return /^[a-z0-9][a-z0-9-]{1,120}$/.test(route.slug);
  }
  if (route.page === 'policy') {
    return SEO_POLICIES.some((p) => p.type === route.type);
  }
  return true;
}

/** CMS content can override informational routes, never store or authentication routes. */
export function cmsSlugForRoute(route: AppRoute): string | null {
  if (route.page === "about" || route.page === "contact" || route.page === "help") return route.page;
  if (route.page === "policy") return POLICY_PATH_MAP[route.type].slice(1);
  if (route.page === "cms-page") return route.slug;
  if (route.page === "not-found" && /^\/[a-z0-9-]+$/i.test(route.path || "")) return route.path!.slice(1).toLowerCase();
  return null;
}
