import React, { Suspense, lazy, useEffect, useState } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import { StoreProvider, useStore } from './context/StoreContext';
import { isSafeHrefOrUrl } from './shared/siteBuilder';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StoreHeader } from './components/StoreHeader';
import { StoreFooter } from './components/StoreFooter';
import { CartDrawer } from './components/CartDrawer';
import { ToastContainer } from './components/ToastContainer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { MaintenanceBanner } from './components/MaintenanceBanner';
import { RouteSkeleton } from './components/RouteSkeleton';
import { SeoHead } from './components/SeoHead';
import { HomePage } from './pages/HomePage';
import {
  AllProductsPage,
  CategoriesPage,
  ProductDetailPage,
  SearchResultsPage,
} from './pages/CatalogPages';
import { NotFoundPage } from './pages/NotFoundPage';
import { CmsCustomPage } from './components/CmsCustomPage';

// Retry transient dynamic import failures (e.g., proxy blips or dev restarts) before escalating
function lazyWithRetry<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
  chunkKey: string
) {
  return lazy(async () => {
    try {
      const mod = await loader();
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.removeItem(`netoday_retry_${chunkKey}`);
        } catch {
          // Ignore storage errors in restricted iframes
        }
      }
      return mod;
    } catch (firstErr) {
      await new Promise((r) => setTimeout(r, 350));
      try {
        return await loader();
      } catch (secondErr) {
        if (typeof window !== 'undefined') {
          try {
            const flag = `netoday_retry_${chunkKey}`;
            if (!window.sessionStorage.getItem(flag)) {
              window.sessionStorage.setItem(flag, '1');
              window.location.reload();
              return new Promise<{ default: T }>(() => {});
            }
          } catch {
            // Fall through to ErrorBoundary if storage unavailable
          }
        }
        throw secondErr ?? firstErr;
      }
    }
  });
}

// Route-level code splitting: Admin, Checkout, Customer, Auth & Content load on demand with retry
const AboutPage = lazyWithRetry(
  () => import('./pages/ContentPages').then((m) => ({ default: m.AboutPage })),
  'about'
);
const BlogPage = lazyWithRetry(
  () => import('./pages/ContentPages').then((m) => ({ default: m.BlogPage })),
  'blog'
);
const ContactPage = lazyWithRetry(
  () => import('./pages/ContentPages').then((m) => ({ default: m.ContactPage })),
  'contact'
);
const HelpCentrePage = lazyWithRetry(
  () => import('./pages/ContentPages').then((m) => ({ default: m.HelpCentrePage })),
  'help'
);
const OrderVerificationPage = lazyWithRetry(
  () => import('./pages/ContentPages').then((m) => ({ default: m.OrderVerificationPage })),
  'verify-order'
);
const PolicyPage = lazyWithRetry(
  () => import('./pages/ContentPages').then((m) => ({ default: m.PolicyPage })),
  'policy'
);

const LoginPage = lazyWithRetry(
  () => import('./pages/AuthPages').then((m) => ({ default: m.LoginPage })),
  'login'
);
const RegisterPage = lazyWithRetry(
  () => import('./pages/AuthPages').then((m) => ({ default: m.RegisterPage })),
  'register'
);
const ForgotPasswordPage = lazyWithRetry(
  () => import('./pages/AuthPages').then((m) => ({ default: m.ForgotPasswordPage })),
  'forgot-password'
);

const CartPage = lazyWithRetry(
  () => import('./pages/CheckoutPages').then((m) => ({ default: m.CartPage })),
  'cart'
);
const CheckoutPage = lazyWithRetry(
  () => import('./pages/CheckoutPages').then((m) => ({ default: m.CheckoutPage })),
  'checkout'
);
const PaymentStatusPage = lazyWithRetry(
  () => import('./pages/CheckoutPages').then((m) => ({ default: m.PaymentStatusPage })),
  'payment-status'
);

const CustomerDashboard = lazyWithRetry(
  () => import('./pages/CustomerDashboard').then((m) => ({ default: m.CustomerDashboard })),
  'dashboard'
);
const AdminDashboard = lazyWithRetry(
  () => import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
  'admin'
);
const MockTestsPage = lazyWithRetry(
  () => import('./pages/MockTestsPage').then((m) => ({ default: m.MockTestsPage })),
  'mock-tests'
);
const MockTestRunnerPage = lazyWithRetry(
  () => import('./pages/MockTestsPage').then((m) => ({ default: m.MockTestRunnerPage })),
  'mock-test-runner'
);

const StorefrontOverlays: React.FC = () => {
  const { siteConfig, navigate } = useStore();
  const [popupOpen, setPopupOpen] = useState(false);

  const popup = siteConfig.popup;
  useEffect(() => {
    if (!popup.enabled || !popup.title) {
      setPopupOpen(false);
      return;
    }
    try {
      if (popup.frequency === 'once_per_session') {
        if (window.sessionStorage.getItem('nd_promo_seen') === '1') return;
      } else if (popup.frequency === 'once_per_day') {
        const last = Number(window.localStorage.getItem('nd_promo_ts') || '0');
        if (Date.now() - last < 86_400_000) return;
      }
      setPopupOpen(true);
    } catch {
      setPopupOpen(true);
    }
  }, [popup.enabled, popup.title, popup.frequency]);

  const dismissPopup = () => {
    setPopupOpen(false);
    try {
      if (popup.frequency === 'once_per_session') {
        window.sessionStorage.setItem('nd_promo_seen', '1');
      } else if (popup.frequency === 'once_per_day') {
        window.localStorage.setItem('nd_promo_ts', String(Date.now()));
      }
    } catch {
      // Ignore storage errors in restricted iframes
    }
  };

  const safeHref = popup.ctaHref && isSafeHrefOrUrl(popup.ctaHref) ? popup.ctaHref : '/mock-tests';

  return (
    <>
      {siteConfig.system.maintenanceMode && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 border-b border-amber-500/40 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-950 dark:bg-amber-950/60 dark:text-amber-100"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{siteConfig.system.maintenanceMessage}</span>
        </div>
      )}

      {popupOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={popup.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#071426]/65 p-4 backdrop-blur-[2px]"
        >
          <div className="relative w-full max-w-md border border-[#D4AF37]/50 bg-[#FAF9F6] p-6 text-[#0B132B] shadow-2xl dark:bg-[#0E1833] dark:text-[#FAF9F6]">
            <button
              type="button"
              onClick={dismissPopup}
              aria-label="Close promotion"
              className="absolute right-3 top-3 p-1.5 text-[#64748B] hover:text-[#0B132B] dark:hover:text-[#D4AF37] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8A6208] dark:text-[#D4AF37]">
              Announcement
            </p>
            <h2 className="font-editorial mt-1.5 text-xl font-bold">{popup.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#64748B] dark:text-[#CBD5E1]">{popup.message}</p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              {safeHref.startsWith('http') ? (
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={dismissPopup}
                  className="btn-gold-gradient inline-flex min-h-[40px] items-center px-5 py-2 text-xs font-bold"
                >
                  {popup.ctaLabel || 'Learn More'}
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    dismissPopup();
                    if (safeHref === '/mock-tests') navigate({ page: 'mock-tests' });
                    else if (safeHref === '/bundles') navigate({ page: 'products', filter: 'bundles' });
                    else if (safeHref === '/free-resources') navigate({ page: 'products', filter: 'free' });
                    else navigate({ page: 'products' });
                  }}
                  className="btn-gold-gradient inline-flex min-h-[40px] items-center px-5 py-2 text-xs font-bold cursor-pointer"
                >
                  {popup.ctaLabel || 'Explore Now'}
                </button>
              )}
              <button
                type="button"
                onClick={dismissPopup}
                className="min-h-[40px] px-3 py-2 text-xs font-medium text-[#64748B] hover:text-[#0B132B] dark:text-[#CBD5E1] cursor-pointer"
              >
                Maybe later
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

const AppShell: React.FC = () => {
  const { route } = useStore();
  const isAdminRoute = route.page === 'admin';

  const renderPage = () => {
    switch (route.page) {
      case 'home':
        return <HomePage />;
      case 'products':
        return <AllProductsPage categorySlug={route.categorySlug} filter={route.filter} />;
      case 'categories':
        return <CategoriesPage />;
      case 'product':
        return <ProductDetailPage slug={route.slug} />;
      case 'search':
        return <SearchResultsPage initialQuery={route.query} />;
      case 'cart':
        return <CartPage />;
      case 'checkout':
        return <CheckoutPage />;
      case 'payment-status':
        return <PaymentStatusPage orderId={route.orderId} />;
      case 'login':
        return <LoginPage />;
      case 'register':
        return <RegisterPage />;
      case 'forgot-password':
        return <ForgotPasswordPage />;
      case 'dashboard':
        return <CustomerDashboard initialTab={route.tab} />;
      case 'verify-order':
        return <OrderVerificationPage />;
      case 'help':
        return <HelpCentrePage />;
      case 'contact':
        return <ContactPage />;
      case 'about':
        return <AboutPage />;
      case 'blog':
        return <BlogPage slug={route.slug} />;
      case 'mock-tests':
        return <MockTestsPage />;
      case 'mock-test':
        return <MockTestRunnerPage slug={route.slug} />;
      case 'policy':
        return <PolicyPage type={route.type} />;
      case 'cms-page':
        return <CmsCustomPage slug={route.slug} />;
      case 'admin':
        return <AdminDashboard initialSection={route.section} />;
      case 'not-found': {
        const cleanSlug = (route.path || '').replace(/^\/+|\/+$/g, '');
        if (cleanSlug && /^[a-z0-9-]+$/i.test(cleanSlug)) {
          return <CmsCustomPage slug={cleanSlug.toLowerCase()} />;
        }
        return <NotFoundPage path={route.path} />;
      }
      default:
        return <NotFoundPage />;
    }
  };

  if (isAdminRoute) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] text-[#0B132B] dark:bg-[#070D1F] dark:text-[#F4F2EC]">
        <SeoHead />
        <OfflineIndicator />
        <Suspense fallback={<RouteSkeleton />}>{renderPage()}</Suspense>
        <CartDrawer />
        <ToastContainer />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F6] text-[#0B132B] dark:bg-[#070D1F] dark:text-[#F4F2EC]">
      <SeoHead />
      <OfflineIndicator />
      <MaintenanceBanner />
      <StorefrontOverlays />
      <StoreHeader />
      <main className="flex-1">
        <Suspense fallback={<RouteSkeleton />}>{renderPage()}</Suspense>
      </main>
      <StoreFooter />
      <CartDrawer />
      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <AppShell />
      </StoreProvider>
    </ErrorBoundary>
  );
}
