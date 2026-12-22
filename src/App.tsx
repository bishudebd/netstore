import React, { Suspense, lazy } from 'react';
import { StoreProvider, useStore } from './context/StoreContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StoreHeader } from './components/StoreHeader';
import { StoreFooter } from './components/StoreFooter';
import { CartDrawer } from './components/CartDrawer';
import { ToastContainer } from './components/ToastContainer';
import { OfflineIndicator } from './components/OfflineIndicator';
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
      case 'admin':
        return <AdminDashboard initialSection={route.section} />;
      case 'not-found':
        return <NotFoundPage path={route.path} />;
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
