import React, { useMemo, useState } from 'react';
import {
  Search,
  ShoppingBag,
  User,
  Moon,
  Sun,
  X,
  Home,
  LayoutGrid,
  BookMarked,
  ArrowRight,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../data/catalog';
import { AppLink } from './AppLink';
import type { AppRoute } from '../types/store';

const prefetchCatalog = () => {
  void import('../pages/CatalogPages');
};

const prefetchCustomer = () => {
  void import('../pages/CustomerDashboard');
};

export const StoreHeader: React.FC = () => {
  const {
    route,
    navigate,
    darkMode,
    toggleDarkMode,
    cart,
    products,
    categories,
    setCartDrawerOpen,
    session,
    announcementDismissed,
    dismissAnnouncement,
    settings,
    siteConfig,
  } = useStore();
  const [searchOpen, setSearchOpen] = useState(false);
  const [queryText, setQueryText] = useState('');

  const quickSuggestions = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const published = products.filter((p) => p.status === 'published');
    if (!q) return published.slice(0, 4);
    return published
      .filter((p) => {
        const catName = categories.find((c) => c.id === p.categoryId)?.name || '';
        return (
          p.title.toLowerCase().includes(q) ||
          catName.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .slice(0, 5);
  }, [products, categories, queryText]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = queryText.trim();
    setSearchOpen(false);
    navigate({ page: 'search', query: cleaned });
  };

  const navItems: { label: string; active: boolean; to: AppRoute }[] = [
    { label: 'Home', active: route.page === 'home', to: { page: 'home' } },
    { label: 'Study Bundles', active: route.page === 'products' && route.filter === 'bundles', to: { page: 'products', filter: 'bundles' } },
    { label: 'Exams', active: route.page === 'categories', to: { page: 'categories' } },
    { label: 'Mock Tests', active: route.page === 'mock-tests' || route.page === 'mock-test', to: { page: 'mock-tests' } },
    { label: 'Free', active: route.page === 'products' && route.filter === 'free', to: { page: 'products', filter: 'free' } },
    { label: 'About', active: route.page === 'about', to: { page: 'about' } },
    { label: 'Contact', active: route.page === 'contact', to: { page: 'contact' } },
  ];

  return (
    <>
      {(siteConfig.announcement.enabled ?? settings.announcementVisible) && !announcementDismissed && (
        <div className="border-b border-[#E8B73E]/25 bg-[#102B50] text-[#F9D978]">
          <div className="mx-auto flex h-9 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 text-xs">
            <p className="truncate font-medium tracking-wide text-[#F7F8FC]">
              <span className="mr-2 font-semibold text-[#F9D978]">{siteConfig.appearance.brandName || 'NEToday'}:</span>
              {siteConfig.announcement.text || settings.announcement}
            </p>
            <button
              type="button"
              onClick={dismissAnnouncement}
              aria-label="Dismiss announcement"
              className="shrink-0 p-1 text-[#F7F8FC]/70 transition-colors hover:text-[#F9D978] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Approved Navy-and-Gold Sticky Top Bar (Strict 3-Zone Single-Line Contract) */}
      <header className="sticky top-0 z-40 border-b border-[#E8B73E]/25 bg-[#071426]/98 backdrop-blur-md pt-safe shadow-[0_6px_24px_-12px_rgba(7,20,38,0.55)]">
        <div className="mx-auto flex h-14 sm:h-16 max-w-7xl items-center justify-between gap-2 sm:gap-6 px-3 sm:px-6 lg:px-8">
          {/* Zone 1: Brand mark & wordmark */}
          <AppLink
            to={{ page: 'home' }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-[#FFFFFF] transition-opacity hover:opacity-90 cursor-pointer"
          >
            {siteConfig.appearance.logoUrl ? (
              <img
                src={siteConfig.appearance.logoUrl}
                alt={siteConfig.appearance.brandName || 'NEToday'}
                className="h-8 w-8 rounded-md object-contain"
              />
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-gradient-to-br from-[#E8B73E] to-[#F9D978] text-xs font-extrabold tracking-tight text-[#071426] shadow-sm">
                NE
              </span>
            )}
            <span className="font-editorial text-[16px] sm:text-lg font-extrabold tracking-tight">
              {siteConfig.appearance.brandName || 'NEToday'}{' '}
              <span className="text-[#F9D978]">{siteConfig.appearance.brandHighlight || 'Store'}</span>
            </span>
          </AppLink>

          {/* Zone 2: Single-line navigation links */}
          <nav className="hidden lg:flex items-center gap-4 text-[13px] font-medium" aria-label="Primary navigation">
            {navItems.map((item) => (
              <AppLink
                key={item.label}
                to={item.to}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                  item.active
                    ? 'text-[#F9D978] underline decoration-[#E8B73E] decoration-2 underline-offset-[10px]'
                    : 'text-[#E2E8F0] hover:text-[#F9D978]'
                }`}
              >
                {item.label}
              </AppLink>
            ))}
          </nav>

          {/* Zone 3: Action controls (Search, Theme, Account, Gold-Gradient Cart CTA) */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              onMouseEnter={prefetchCatalog}
              aria-label="Search study editions"
              className="flex h-10 w-10 items-center justify-center rounded-md text-[#E2E8F0] transition-colors hover:bg-[#102B50] hover:text-[#F9D978] cursor-pointer"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-10 w-10 items-center justify-center rounded-md text-[#E2E8F0] transition-colors hover:bg-[#102B50] hover:text-[#F9D978] cursor-pointer"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <AppLink
              to={session ? { page: 'dashboard', tab: 'overview' } : { page: 'login' }}
              onMouseEnter={prefetchCustomer}
              aria-label={session ? 'Open personal library' : 'Login or Sign Up'}
              className="hidden sm:flex h-10 items-center gap-1.5 rounded-md border border-white/15 px-3 text-[13px] font-medium text-[#F7F8FC] transition-colors hover:border-[#E8B73E]/60 hover:text-[#F9D978] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <User className="h-4 w-4" />
              <span>{session ? 'Library' : 'Login'}</span>
            </AppLink>
            <button
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              aria-label={`Shopping cart (${cart.length} items)`}
              className="btn-gold-gradient flex h-10 items-center gap-1.5 sm:gap-2 rounded-md px-3 sm:px-3.5 text-[13px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">Cart</span>
              <span className="tabular-nums">({cart.length})</span>
            </button>
          </div>
        </div>

        {/* Expandable Search Panel with live suggestions */}
        {searchOpen && (
          <div className="border-t border-[#E8B73E]/25 bg-[#071426] px-4 py-4 shadow-lg">
            <div className="mx-auto max-w-3xl space-y-4">
              <form onSubmit={handleSearchSubmit} className="flex items-center gap-3 rounded-lg border border-white/20 bg-[#102B50] px-3.5 py-2 focus-within:border-[#E8B73E]">
                <Search className="h-4 w-4 shrink-0 text-[#F9D978]" />
                <input
                  type="search"
                  autoFocus
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="Search Tripura GK, JRBT, LDC & UDC, Banking, Resume Templates..."
                  className="w-full bg-transparent text-sm text-[#FFFFFF] placeholder:text-[#CBD5E1] focus:outline-none"
                />
                <button
                  type="submit"
                  className="btn-gold-gradient rounded-md px-4 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Search
                </button>
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  aria-label="Close search"
                  className="p-1 text-[#CBD5E1] hover:text-[#F9D978] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </form>

              {quickSuggestions.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[#CBD5E1]">
                    {queryText.trim() ? 'Matching Study Materials' : 'Popular Study Materials'}
                  </p>
                  <ul className="divide-y divide-white/10">
                    {quickSuggestions.map((p) => (
                      <li key={p.id}>
                        <AppLink
                          to={{ page: 'product', slug: p.slug }}
                          onNavigate={() => setSearchOpen(false)}
                          className="flex w-full items-center justify-between gap-4 py-2 text-left text-sm transition-colors hover:text-[#F9D978]"
                        >
                          <span className="truncate font-medium text-[#FFFFFF]">
                            {p.title}
                          </span>
                          <span className="flex items-center gap-2 shrink-0 text-xs tabular-nums text-[#F9D978]">
                            <span>{formatINR(p.isFree ? 0 : p.discountedPricePaise)}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </span>
                        </AppLink>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid h-14 grid-cols-5 border-t border-[#E8B73E]/25 bg-[#071426]/98 backdrop-blur-md pb-safe md:hidden"
      >
        {[
          { label: 'Home', icon: Home, active: route.page === 'home', to: { page: 'home' } as AppRoute },
          { label: 'Exams', icon: LayoutGrid, active: route.page === 'categories', to: { page: 'categories' } as AppRoute },
          { label: 'Search', icon: Search, active: route.page === 'search', to: { page: 'search', query: '' } as AppRoute },
          {
            label: 'Library',
            icon: BookMarked,
            active: route.page === 'dashboard' && route.tab === 'downloads',
            to: (session ? { page: 'dashboard', tab: 'downloads' } : { page: 'login' }) as AppRoute,
          },
          {
            label: 'Account',
            icon: User,
            active: route.page === 'login' || (route.page === 'dashboard' && route.tab !== 'downloads'),
            to: (session ? { page: 'dashboard', tab: 'overview' } : { page: 'login' }) as AppRoute,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <AppLink
              key={item.label}
              to={item.to}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                item.active ? 'text-[#F9D978]' : 'text-[#CBD5E1]'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={item.active ? 2.25 : 1.75} />
              <span>{item.label}</span>
            </AppLink>
          );
        })}
      </nav>
    </>
  );
};
