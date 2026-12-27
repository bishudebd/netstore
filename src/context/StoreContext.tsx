import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  deleteUser,
  testFirestoreConnection,
  handleFirestoreError,
  OperationType,
  type User,
} from '../lib/firebase';
import {
  INITIAL_AUTOMATIONS,
  INITIAL_BLOG_ARTICLES,
  INITIAL_CATEGORIES,
  INITIAL_COUPONS,
  INITIAL_DEMO_ENTITLEMENTS,
  INITIAL_DEMO_ORDERS,
  INITIAL_DOWNLOAD_LOGS,
  INITIAL_EMAIL_LOGS,
  INITIAL_EMAIL_TEMPLATES,
  INITIAL_PRODUCTS,
  INITIAL_REVIEW_QUEUE,
  INITIAL_SETTINGS,
  INITIAL_TICKETS,
  maskEmail,
} from '../data/catalog';
import { INITIAL_MOCK_TESTS } from '../data/mockTests';
import type {
  AppRoute,
  AuditLog,
  AutomationJob,
  BlogArticle,
  CartItem,
  Category,
  Coupon,
  DownloadLog,
  EmailLog,
  EmailTemplate,
  Entitlement,
  MockTest,
  MockTestAttempt,
  MockTestQuestion,
  Order,
  Product,
  ProductStatus,
  ReviewQueueItem,
  SupportTicket,
  TicketCategory,
  UserRole,
  WebsiteSettings,
} from '../types/store';
import { parsePathToRoute, resolveRedirect, routeToPath } from '../shared/routes';
import {
  DEFAULT_SITE_CONFIG,
  applyAppearanceTokensToDocument,
  type MarketingCampaign,
  type SiteConfig,
} from '../shared/siteBuilder';
import { fetchPublicSiteConfig } from '../lib/adminApi';
import { fetchPublicCategories, fetchPublicProducts } from '../lib/productApi';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export interface IntegrationStatus {
  runtime?: string;
  storeMode: string;
  supabaseConfigured?: boolean;
  supabasePublishableSet?: boolean;
  razorpayConfigured: boolean;
  razorpayMode: string;
  webhookSecretConfigured: boolean;
  geminiConfigured: boolean;
  emailProvider?: string;
  emailConfigured: boolean;
  storageAdapter?: string;
  privateBucket?: string;
  webhookUrl?: string;
  cronSchedules?: string[];
  cronProtected: boolean;
  firebaseConfigured?: boolean;
  r2Bound?: boolean;
  turnstileConfigured?: boolean;
  resendConfigured?: boolean;
  ga4Configured?: boolean;
  gscConfigured?: boolean;
  errors?: string[];
}

export interface AppUserSession {
  uid: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  isDemoSession: boolean;
  phone?: string;
  state?: string;
}

// Public shop must never fall back to AI Studio sample data or browser-created admin sessions.
export const IS_PRODUCTION_STORE = typeof window !== 'undefined' &&
  ['shop.netoday.in', 'store.netoday.in', 'netstore.bishudeb.workers.dev'].includes(window.location.hostname);

const STORAGE_KEYS = {
  theme: 'netoday_theme',
  cart: IS_PRODUCTION_STORE ? 'netoday_live_cart' : 'netoday_cart',
  wishlist: IS_PRODUCTION_STORE ? 'netoday_live_wishlist' : 'netoday_wishlist',
  demoSession: 'netoday_demo_session',
  mockTests: IS_PRODUCTION_STORE ? 'netoday_live_mock_tests' : 'netoday_mock_tests',
  mockAttempts: IS_PRODUCTION_STORE ? 'netoday_live_mock_attempts' : 'netoday_mock_attempts',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

// Keep persisted items separate from the visible catalogue. Only a definitive
// live quote rejection may evict an otherwise well-formed saved item.
function readSavedCart(): CartItem[] {
  const saved = readStorage<unknown>(STORAGE_KEYS.cart, []);
  if (!Array.isArray(saved)) return [];
  const seen = new Set<string>();
  return saved.flatMap((item) => {
    const id = item?.productId;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(id) || seen.has(id)) return [];
    seen.add(id);
    return [{ productId: id, quantity: 1 }];
  });
}

async function checkCartAvailability(ids: string[]): Promise<'available' | 'unavailable' | 'unknown'> {
  try {
    const response = await fetch('/api/checkout/quote', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productIds: ids }), signal: AbortSignal.timeout(12000),
    });
    const data = await response.json();
    if (response.ok && data.ok === true && data.quote) return 'available';
    if (response.status === 409 && data.error === 'One or more editions are unavailable for secure delivery. Remove them and try again.') return 'unavailable';
  } catch { /* Do not remove customer selections on temporary failures. */ }
  return 'unknown';
}

export type CatalogLoadState = 'loading' | 'ready' | 'error';

interface StoreContextValue {
  route: AppRoute;
  navigate: (next: AppRoute, options?: { replace?: boolean }) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  cartDrawerOpen: boolean;
  setCartDrawerOpen: (open: boolean) => void;
  announcementDismissed: boolean;
  dismissAnnouncement: () => void;
  toasts: ToastItem[];
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void;
  dismissToast: (id: string) => void;

  // Auth & Session
  authReady: boolean;
  firebaseUser: User | null;
  session: AppUserSession | null;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  deleteAccount: () => Promise<void>;
  enterDemoCustomerSession: () => void;
  enterDemoAdminSession: () => void;
  logout: () => Promise<void>;
  updateCustomerProfile: (updates: { displayName: string; phone?: string; state?: string }) => Promise<void>;

  // Store Data
  categories: Category[];
  products: Product[];
  productsLoadState: CatalogLoadState;
  categoriesLoadState: CatalogLoadState;
  cart: CartItem[];
  cartChecking: boolean;
  cartHasHiddenItems: boolean;
  retryCart: () => void;
  removeHiddenCartItems: () => void;
  wishlist: string[];
  orders: Order[];
  entitlements: Entitlement[];
  downloadLogs: DownloadLog[];
  coupons: Coupon[];
  tickets: SupportTicket[];
  emailTemplates: EmailTemplate[];
  emailLogs: EmailLog[];
  automations: AutomationJob[];
  reviewQueue: ReviewQueueItem[];
  blogArticles: BlogArticle[];
  mockTests: MockTest[];
  mockTestAttempts: MockTestAttempt[];
  auditLogs: AuditLog[];
  settings: WebsiteSettings;
  integrationStatus: IntegrationStatus | null;
  siteConfig: SiteConfig;
  activeCampaigns: MarketingCampaign[];
  refreshSiteConfig: () => Promise<void>;

  // Cart & Wishlist Actions
  addToCart: (productId: string, openDrawer?: boolean) => void;
  buyNow: (productId: string) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  toggleWishlist: (productId: string) => void;

  // Checkout & Secure Delivery
  recordCompletedOrder: (order: Order) => void;
  requestSecureDownload: (entitlement: Entitlement) => Promise<boolean>;

  // Admin & Operations
  addProduct: (product: Product) => void;
  updateProductStatus: (productId: string, status: ProductStatus) => void;
  updateProductSeo: (productId: string, patch: { seoTitle: string; metaDescription: string; slug: string }) => void;
  updateProductFileMeta: (
    productId: string,
    meta: { fileSize: string; pdfSourceType?: 'url' | 'upload'; pdfFileName?: string; hasPdfAttached: boolean }
  ) => void;
  deleteProduct: (productId: string) => void;
  addCategory: (cat: Category) => void;
  toggleCategoryStatus: (catId: string) => void;
  addCoupon: (coupon: Coupon) => void;
  toggleCoupon: (code: string) => void;
  revokeEntitlement: (entitlementId: string, reason: string) => void;
  resetEntitlementDownloads: (entitlementId: string) => void;
  processRefund: (orderId: string) => void;
  toggleAutomation: (jobId: string) => void;
  runAutomationNow: (jobId: string) => void;
  createSupportTicket: (input: { category: TicketCategory; subject: string; message: string; orderId?: string }) => void;
  updateTicketStatus: (ticketId: string, status: SupportTicket['status'], response?: string) => void;
  submitToReviewQueue: (item: ReviewQueueItem) => void;
  updateReviewItem: (id: string, status: ReviewQueueItem['status']) => void;
  updateEmailTemplate: (id: string, subject: string, body: string, enabled: boolean) => void;
  updateSettings: (partial: Partial<WebsiteSettings>) => void;
  appendAuditLog: (action: string, target: string, details: string) => void;

  // Mock Tests
  saveMockTestAttempt: (attempt: MockTestAttempt) => void;
  addMockTest: (test: MockTest) => void;
  toggleMockTestPublished: (testId: string) => void;
  deleteMockTest: (testId: string) => void;
  addMockTestQuestion: (testId: string, question: MockTestQuestion) => void;
  deleteMockTestQuestion: (testId: string, questionId: string) => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<AppRoute>(() => {
    if (typeof window === 'undefined') return { page: 'home' };
    const redirect = resolveRedirect(window.location.pathname, window.location.search);
    if (redirect) {
      window.history.replaceState(null, '', redirect);
      const url = new URL(redirect, window.location.origin);
      return parsePathToRoute(url.pathname, url.search);
    }
    return parsePathToRoute(window.location.pathname, window.location.search);
  });
  const [darkMode, setDarkMode] = useState<boolean>(() => readStorage(STORAGE_KEYS.theme, false));
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Auth
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [demoSession, setDemoSession] = useState<AppUserSession | null>(() =>
    IS_PRODUCTION_STORE ? null : readStorage<AppUserSession | null>(STORAGE_KEYS.demoSession, null)
  );
  const [resolvedRole, setResolvedRole] = useState<UserRole>('customer');

  // Store Data
  const [categories, setCategories] = useState<Category[]>(IS_PRODUCTION_STORE ? [] : INITIAL_CATEGORIES);
  const [products, setProducts] = useState<Product[]>(IS_PRODUCTION_STORE ? [] : INITIAL_PRODUCTS);
  const [savedCart, setCart] = useState<CartItem[]>(readSavedCart);
  const [productsLoadState, setProductsLoadState] = useState<CatalogLoadState>(IS_PRODUCTION_STORE ? 'loading' : 'ready');
  const [categoriesLoadState, setCategoriesLoadState] = useState<CatalogLoadState>(IS_PRODUCTION_STORE ? 'loading' : 'ready');
  const catalogRequest = useRef(0);
  const [checkedCartKey, setCheckedCartKey] = useState('');
  const [cartRetry, setCartRetry] = useState(0);
  const cartIds = savedCart.map((item) => item.productId).join('|');
  const cartKey = cartIds ? cartIds + ':' + cartRetry : '';
  const cartChecking = IS_PRODUCTION_STORE && savedCart.length > 0 && (productsLoadState === 'loading' || checkedCartKey !== cartKey);
  const cart = useMemo(() => IS_PRODUCTION_STORE
    ? savedCart.filter((item) => products.some((product) => product.id === item.productId))
    : savedCart, [savedCart, products]);
  const cartHasHiddenItems = IS_PRODUCTION_STORE && savedCart.length > cart.length;
  const removeHiddenCartItems = useCallback(() => {
    setCart((prev) => prev.filter((item) => products.some((product) => product.id === item.productId)));
  }, [products]);
  const [wishlist, setWishlist] = useState<string[]>(() => readStorage(STORAGE_KEYS.wishlist, IS_PRODUCTION_STORE ? [] : ['prod-tripura-gk-500']));
  const [orders, setOrders] = useState<Order[]>(IS_PRODUCTION_STORE ? [] : INITIAL_DEMO_ORDERS);
  const [entitlements, setEntitlements] = useState<Entitlement[]>(IS_PRODUCTION_STORE ? [] : INITIAL_DEMO_ENTITLEMENTS);
  const [downloadLogs, setDownloadLogs] = useState<DownloadLog[]>(IS_PRODUCTION_STORE ? [] : INITIAL_DOWNLOAD_LOGS);
  const [coupons, setCoupons] = useState<Coupon[]>(IS_PRODUCTION_STORE ? [] : INITIAL_COUPONS);
  const [tickets, setTickets] = useState<SupportTicket[]>(IS_PRODUCTION_STORE ? [] : INITIAL_TICKETS);
  const [emailTemplates, setEmailTemplates] = useState<EmailTemplate[]>(IS_PRODUCTION_STORE ? [] : INITIAL_EMAIL_TEMPLATES);
  const [emailLogs, setEmailLogs] = useState<EmailLog[]>(IS_PRODUCTION_STORE ? [] : INITIAL_EMAIL_LOGS);
  const [automations, setAutomations] = useState<AutomationJob[]>(IS_PRODUCTION_STORE ? [] : INITIAL_AUTOMATIONS);
  const [reviewQueue, setReviewQueue] = useState<ReviewQueueItem[]>(IS_PRODUCTION_STORE ? [] : INITIAL_REVIEW_QUEUE);
  const [blogArticles] = useState<BlogArticle[]>(IS_PRODUCTION_STORE ? [] : INITIAL_BLOG_ARTICLES);
  const [mockTests, setMockTests] = useState<MockTest[]>(() => {
    if (IS_PRODUCTION_STORE) return [];
    const stored = readStorage<MockTest[] | null>(STORAGE_KEYS.mockTests, null);
    if (Array.isArray(stored) && stored.length > 0) return stored;
    return INITIAL_MOCK_TESTS;
  });
  const [mockTestAttempts, setMockTestAttempts] = useState<MockTestAttempt[]>(() =>
    readStorage<MockTestAttempt[]>(STORAGE_KEYS.mockAttempts, [])
  );
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(IS_PRODUCTION_STORE ? [] : [
    {
      id: 'aud-1',
      actorEmail: 'bishudeb@netoday.in',
      actorRole: 'super_admin',
      action: 'Store Initialized',
      target: 'NEToday Digital Store',
      details: 'Provisioned Demo Mode catalogue and hardened Firestore rules.',
      createdAt: '2026-12-19 04:40 IST',
    },
  ]);
  const [settings, setSettings] = useState<WebsiteSettings>(INITIAL_SETTINGS);
  const [integrationStatus, setIntegrationStatus] = useState<IntegrationStatus | null>(null);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [activeCampaigns, setActiveCampaigns] = useState<MarketingCampaign[]>([]);

  const refreshSiteConfig = useCallback(async () => {
    const request = ++catalogRequest.current;
    if (IS_PRODUCTION_STORE) {
      setProductsLoadState('loading');
      setCategoriesLoadState('loading');
    }
    // Resolve each resource independently: a slow CMS or categories response
    // must not prevent an already loaded edition from being displayed.
    await Promise.all([
      fetchPublicSiteConfig().then((res) => {
        if (request !== catalogRequest.current) return;
        setSiteConfig(res.config);
        setActiveCampaigns(res.campaigns);
      }).catch(() => { /* Keep the existing site configuration. */ }),
      fetchPublicProducts(undefined, IS_PRODUCTION_STORE).then((liveProducts) => {
        if (request !== catalogRequest.current) return;
        if (IS_PRODUCTION_STORE || liveProducts.length > 0) setProducts(liveProducts);
        setProductsLoadState('ready');
      }).catch(() => {
        if (request === catalogRequest.current) setProductsLoadState('error');
      }),
      fetchPublicCategories(IS_PRODUCTION_STORE).then((liveCategories) => {
        if (request !== catalogRequest.current) return;
        if (IS_PRODUCTION_STORE || liveCategories.length > 0) setCategories(liveCategories);
        setCategoriesLoadState('ready');
      }).catch(() => {
        if (request === catalogRequest.current) setCategoriesLoadState('error');
      }),
    ]);
  }, []);

  useEffect(() => {
    void refreshSiteConfig();
  }, [refreshSiteConfig]);

  const retryCart = useCallback(() => {
    setCartRetry((prev) => prev + 1);
    void refreshSiteConfig();
  }, [refreshSiteConfig]);

  useEffect(() => {
    if (!IS_PRODUCTION_STORE || !cartIds) { setCheckedCartKey(''); return; }
    let cancelled = false;
    const ids = cartIds.split('|');
    void (async () => {
      const unavailable = new Set<string>();
      // The quote endpoint accepts up to 20 distinct IDs per request.
      for (let start = 0; start < ids.length; start += 20) {
        const batch = ids.slice(start, start + 20);
        const result = await checkCartAvailability(batch);
        if (cancelled) return;
        if (result === 'unavailable') {
          if (batch.length === 1) unavailable.add(batch[0]);
          else {
            const results = await Promise.all(batch.map((id) => checkCartAvailability([id])));
            if (cancelled) return;
            batch.forEach((id, index) => { if (results[index] === 'unavailable') unavailable.add(id); });
          }
        }
      }
      if (cancelled) return;
      if (unavailable.size) {
        setCart((prev) => prev.filter((item) => !unavailable.has(item.productId)));
      }
      setCheckedCartKey(cartKey);
    })();
    return () => { cancelled = true; };
  }, [cartIds, cartKey]);

  useEffect(() => {
    applyAppearanceTokensToDocument(siteConfig.appearance);
  }, [siteConfig.appearance]);

  const notify = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((next: AppRoute, options?: { replace?: boolean }) => {
    const targetPath = routeToPath(next);
    if (typeof window !== 'undefined') {
      const current = `${window.location.pathname}${window.location.search}`;
      if (current !== targetPath) {
        if (options?.replace) {
          window.history.replaceState(null, '', targetPath);
        } else {
          window.history.pushState(null, '', targetPath);
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setRoute(next);
    setCartDrawerOpen(false);
  }, []);

  // Keep route synchronized with browser Back / Forward buttons
  useEffect(() => {
    const handlePopState = () => {
      const redirect = resolveRedirect(window.location.pathname, window.location.search);
      if (redirect) {
        window.history.replaceState(null, '', redirect);
        const url = new URL(redirect, window.location.origin);
        setRoute(parsePathToRoute(url.pathname, url.search));
      } else {
        setRoute(parsePathToRoute(window.location.pathname, window.location.search));
      }
      setCartDrawerOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Theme sync with Tailwind v4 `.dark` class
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem(STORAGE_KEYS.theme, JSON.stringify(darkMode));
  }, [darkMode]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(savedCart));
  }, [savedCart]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.wishlist, JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    if (demoSession) localStorage.setItem(STORAGE_KEYS.demoSession, JSON.stringify(demoSession));
    else localStorage.removeItem(STORAGE_KEYS.demoSession);
  }, [demoSession]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.mockTests, JSON.stringify(mockTests));
    } catch {
      // Ignore storage quota errors in restricted preview iframes
    }
  }, [mockTests]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.mockAttempts, JSON.stringify(mockTestAttempts));
    } catch {
      // Ignore storage quota errors in restricted preview iframes
    }
  }, [mockTestAttempts]);

  // Defer non-critical Firestore connectivity & integration diagnostics until browser is idle
  useEffect(() => {
    let cancelled = false;
    const runDiagnostics = () => {
      if (cancelled) return;
      testFirestoreConnection();
      fetch('/api/integrations/status')
        .then((r) => r.json())
        .then((data) => {
          if (!cancelled) setIntegrationStatus(data);
        })
        .catch(() => {
          if (!cancelled) setIntegrationStatus(null);
        });
    };
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const id = (window as unknown as { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback(
        runDiagnostics,
        { timeout: 1500 }
      );
      return () => {
        cancelled = true;
        (window as unknown as { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(id);
      };
    }
    const timer = globalThis.setTimeout(runDiagnostics, 800);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setDemoSession(null);
        // Production roles are resolved by the Worker using verified Firebase identity
        // and the private Supabase staff directory. Never trust the client for grants.
        setResolvedRole('customer');
        if (IS_PRODUCTION_STORE) {
          try {
            const token = await user.getIdToken();
            const res = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
            const data = await res.json() as { ok?: boolean; user?: { role?: UserRole } };
            if (auth.currentUser?.uid === user.uid && res.ok && data.ok && data.user?.role) {
              const role = data.user.role;
              if (['super_admin','admin','product_editor','content_reviewer','marketing_manager','customer_support','finance_manager','customer'].includes(role)) setResolvedRole(role);
            }
          } catch { /* fail closed */ }
        } else if (user.email === 'bishudeb@netoday.in' && user.emailVerified) {
          setResolvedRole('super_admin');
        } else {
          try {
            const roleSnap = await getDoc(doc(db, 'roles', user.uid));
            if (roleSnap.exists()) {
              setResolvedRole((roleSnap.data().role as UserRole) || 'customer');
            } else {
              setResolvedRole('customer');
            }
          } catch {
            setResolvedRole('customer');
          }
        }
        // Sync basic profile document safely if verified
        try {
          await setDoc(
            doc(db, 'users', user.uid),
            {
              uid: user.uid,
              displayName: user.displayName || user.email?.split('@')[0] || 'Customer',
              email: user.email || '',
              emailVerified: user.emailVerified,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch (err) {
          // Only log structured error without blocking preview UI
          console.warn('Profile sync skipped:', err);
        }
      } else {
        setResolvedRole('customer');
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const session: AppUserSession | null = useMemo(() => {
    if (firebaseUser) {
      return {
        uid: firebaseUser.uid,
        displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Customer',
        email: firebaseUser.email || '',
        emailVerified: firebaseUser.emailVerified,
        role: resolvedRole,
        isDemoSession: false,
      };
    }
    return IS_PRODUCTION_STORE ? null : demoSession;
  }, [firebaseUser, resolvedRole, demoSession]);

  // A live account's library is loaded from verified server records, never browser-generated entitlements.
  const refreshPurchases = useCallback(async () => {
    if (!IS_PRODUCTION_STORE || !auth.currentUser?.emailVerified) return;
    const u=auth.currentUser;
    try {
      const token=await u.getIdToken();
      const response=await fetch('/api/checkout/purchases',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
      const payload=await response.json() as {ok?:boolean;orders?:Order[];entitlements?:Entitlement[]};
      if(response.ok&&payload.ok&&auth.currentUser?.uid===u.uid){
        setOrders(payload.orders||[]);setEntitlements(payload.entitlements||[]);
      }
    } catch { /* leave prior verified data visible */ }
  }, []);
  useEffect(()=>{
    if(!IS_PRODUCTION_STORE)return;
    setOrders([]);setEntitlements([]);
    void refreshPurchases();
  },[session?.uid,session?.emailVerified,refreshPurchases]);
  useEffect(()=>{
    if(IS_PRODUCTION_STORE&&(route.page==='dashboard'||route.page==='payment-status')) void refreshPurchases();
  },[route,refreshPurchases]);

  const appendAuditLog = useCallback(
    (action: string, target: string, details: string) => {
      setAuditLogs((prev) => [
        {
          id: `aud-${Date.now()}`,
          actorEmail: session?.email || 'system@netoday.in',
          actorRole: session?.role || 'super_admin',
          action,
          target,
          details,
          createdAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
        },
        ...prev,
      ]);
    },
    [session]
  );

  // Auth Actions
  const loginWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Signed in with Google successfully.', 'success');
      navigate({ page: 'dashboard', tab: 'overview' });
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Google sign-in cancelled.', 'error');
    }
  }, [notify, navigate]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      await signInWithEmailAndPassword(auth, email, password);
      notify('Welcome back to NEToday Digital Store.', 'success');
      navigate({ page: 'dashboard', tab: 'overview' });
    },
    [notify, navigate]
  );

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: name });
      await sendEmailVerification(cred.user);
      setEmailLogs((prev) => [
        {
          id: `em-${Date.now()}`,
          event: 'account_registration',
          recipient: email,
          subject: 'Verify your NEToday Digital Store account',
          status: 'simulated',
          retries: 0,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      notify('Account created. Verification email sent.', 'success');
      navigate({ page: 'dashboard', tab: 'overview' });
    },
    [notify, navigate]
  );

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      notify('Verification email sent again.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not send email.', 'error');
    }
  }, [notify]);

  const resetPassword = useCallback(
    async (email: string) => {
      await sendPasswordResetEmail(auth, email);
      notify('Password reset link sent to your email.', 'success');
    },
    [notify]
  );

  const deleteAccount = useCallback(async () => {
    if (demoSession && !firebaseUser) {
      setDemoSession(null);
      notify('Demo session cleared.', 'info');
      navigate({ page: 'home' });
      return;
    }
    if (!auth.currentUser) return;
    try {
      await deleteUser(auth.currentUser);
      notify('Your account has been deleted.', 'info');
      navigate({ page: 'home' });
    } catch {
      notify('Please sign in again before deleting your account.', 'error');
    }
  }, [demoSession, firebaseUser, notify, navigate]);

  const enterDemoCustomerSession = useCallback(() => {
    if (IS_PRODUCTION_STORE) return;
    setDemoSession({
      uid: 'demo-customer-01',
      displayName: 'Ananya Debbarma',
      email: 'ananya.demo@netoday.in',
      emailVerified: true,
      role: 'customer',
      isDemoSession: true,
      state: 'Tripura',
    });
    notify('Entered Demo Customer account (isolated sample data).', 'info');
    navigate({ page: 'dashboard', tab: 'overview' });
  }, [notify, navigate]);

  const enterDemoAdminSession = useCallback(() => {
    if (IS_PRODUCTION_STORE) return;
    setDemoSession({
      uid: 'demo-super-admin',
      displayName: 'Bishudeb (Demo Preview)',
      email: 'bishudeb@netoday.in',
      emailVerified: true,
      role: 'super_admin',
      isDemoSession: true,
    });
    notify('Entered Demo Super Admin preview.', 'info');
    navigate({ page: 'admin', section: 'overview' });
  }, [notify, navigate]);

  const logout = useCallback(async () => {
    if (firebaseUser) await signOut(auth);
    setDemoSession(null);
    notify('Signed out safely.', 'info');
    navigate({ page: 'home' });
  }, [firebaseUser, notify, navigate]);

  const updateCustomerProfile = useCallback(
    async (updates: { displayName: string; phone?: string; state?: string }) => {
      if (firebaseUser) {
        try {
          await updateProfile(firebaseUser, { displayName: updates.displayName });
          await setDoc(
            doc(db, 'users', firebaseUser.uid),
            {
              uid: firebaseUser.uid,
              email: firebaseUser.email || '',
              displayName: updates.displayName,
              phone: updates.phone || '',
              state: updates.state || '',
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
        }
      } else if (demoSession) {
        setDemoSession({ ...demoSession, ...updates });
      }
      notify('Profile updated.', 'success');
    },
    [firebaseUser, demoSession, notify]
  );

  // Cart & Wishlist
  const addToCart = useCallback(
    (productId: string, openDrawer = true) => {
      setCart((prev) => {
        if (prev.some((i) => i.productId === productId)) {
          notify('Item is already in your cart.', 'info');
          return prev;
        }
        notify('Added to cart.', 'success');
        return [...prev, { productId, quantity: 1 }];
      });
      if (openDrawer) setCartDrawerOpen(true);
    },
    [notify]
  );

  const buyNow = useCallback(
    (productId: string) => {
      setCart((prev) => (prev.some((i) => i.productId === productId) ? prev : [...prev, { productId, quantity: 1 }]));
      setCartDrawerOpen(false);
      navigate({ page: 'checkout' });
    },
    [navigate]
  );

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const toggleWishlist = useCallback(
    (productId: string) => {
      setWishlist((prev) => {
        const exists = prev.includes(productId);
        notify(exists ? 'Removed from wishlist.' : 'Saved to wishlist.', 'info');
        return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
      });
    },
    [notify]
  );

  // Order & Entitlement Creation
  const recordCompletedOrder = useCallback(
    (order: Order) => {
      if (IS_PRODUCTION_STORE) { void refreshPurchases(); return; }
      setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);

      if (order.paymentStatus === 'captured') {
        const newEnts: Entitlement[] = [];
        for (const item of order.items) {
          const prod = products.find((p) => p.id === item.productId);
          const expires = new Date(
            Date.now() + (prod?.accessDurationDays ?? 365) * 86400_000
          )
            .toISOString()
            .slice(0, 10);
          newEnts.push({
            id: `ent-${order.id}-${item.productId}`,
            userId: order.userId,
            orderId: order.id,
            productId: item.productId,
            productTitle: item.title,
            version: item.version,
            fileFormat: item.fileFormat,
            fileSize: prod?.fileSize || 'PDF',
            downloadsUsed: 0,
            downloadLimit: prod?.downloadLimit ?? settings.defaultDownloadLimit,
            expiresAt: expires,
            revoked: false,
            createdAt: order.createdAt,
          });
        }
        setEntitlements((prev) => [...newEnts, ...prev]);

        setEmailLogs((prev) => [
          {
            id: `em-${Date.now()}`,
            event: 'order_confirmation',
            recipient: order.userEmail,
            subject: `Order ${order.id} Confirmed — NEToday Digital Store`,
            status: 'simulated',
            retries: 0,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
      } else if (order.paymentStatus === 'failed') {
        setEmailLogs((prev) => [
          {
            id: `em-${Date.now()}`,
            event: 'payment_failure',
            recipient: order.userEmail,
            subject: `Action Needed: Payment Incomplete for ${order.id}`,
            status: 'simulated',
            retries: 0,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
      }
    },
    [products, settings.defaultDownloadLimit, refreshPurchases]
  );

  // Request short-lived signed URL from Express server & trigger real PDF download
  const requestSecureDownload = useCallback(
    async (entitlement: Entitlement): Promise<boolean> => {
      if (!session) {
        notify('Please sign in to access your downloads.', 'error');
        navigate({ page: 'login' });
        return false;
      }
      if (!session.emailVerified) {
        notify('Please verify your email address before downloading purchased files.', 'error');
        return false;
      }
      if (entitlement.revoked) {
        notify('Download access was revoked for this item (refund or chargeback).', 'error');
        return false;
      }
      if (entitlement.downloadsUsed >= entitlement.downloadLimit) {
        notify('Download limit reached. Submit a support ticket to request a reset.', 'error');
        return false;
      }

      try {
        const token=IS_PRODUCTION_STORE?await auth.currentUser?.getIdToken():undefined;
        const res = await fetch('/api/downloads/request-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token?{Authorization:'Bearer '+token}:{}) },
          body: JSON.stringify({
            entitlementId: entitlement.id,
            productId: entitlement.productId,
            orderId: entitlement.orderId,
            buyerEmail: session.email,
            userId: session.isDemoSession ? 'demo-customer-01' : session.uid,
            ttlMinutes: settings.signedUrlTtlMinutes,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.downloadUrl) {
          notify(data.error || 'Could not generate download link.', 'error');
          return false;
        }

        // Trigger actual browser download of the freshly generated watermarked A4 PDF
        const link = document.createElement('a');
        link.href = data.downloadUrl;
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();

        setEntitlements((prev) =>
          prev.map((e) =>
            e.id === entitlement.id ? { ...e, downloadsUsed: e.downloadsUsed + 1 } : e
          )
        );
        setDownloadLogs((prev) => [
          {
            id: `dl-${Date.now()}`,
            userId: session.uid,
            userEmail: session.email,
            orderId: entitlement.orderId,
            productId: entitlement.productId,
            productTitle: entitlement.productTitle,
            watermarkRef: `${entitlement.orderId} · ${maskEmail(session.email)}`,
            downloadedAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
            tokenTtlMinutes: settings.signedUrlTtlMinutes,
          },
          ...prev,
        ]);

        notify(`Secure download started (link expires in ${settings.signedUrlTtlMinutes} mins).`, 'success');
        return true;
      } catch {
        notify('Network error generating signed download URL.', 'error');
        return false;
      }
    },
    [session, settings.signedUrlTtlMinutes, notify, navigate]
  );

  // Admin Mutations
  const addProduct = useCallback(
    (product: Product) => {
      setProducts((prev) => [product, ...prev]);
      appendAuditLog('Product Created', product.title, `Status: ${product.status}`);
      notify(`Created "${product.title}" (${product.status}).`, 'success');
    },
    [appendAuditLog, notify]
  );

  const updateProductStatus = useCallback(
    (productId: string, status: ProductStatus) => {
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, status, lastUpdated: new Date().toISOString().slice(0, 10) } : p))
      );
      appendAuditLog('Product Status Changed', productId, `Moved to ${status}`);
      notify(`Product updated to ${status.replace('_', ' ')}.`, 'success');
    },
    [appendAuditLog, notify]
  );

  const updateProductSeo = useCallback(
    (productId: string, patch: { seoTitle: string; metaDescription: string; slug: string }) => {
      setProducts((prev) =>
        prev.map((p) =>
          p.id === productId
            ? {
                ...p,
                seoTitle: patch.seoTitle.trim(),
                metaDescription: patch.metaDescription.trim(),
                slug: patch.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || p.slug,
                lastUpdated: new Date().toISOString().slice(0, 10),
              }
            : p
        )
      );
      appendAuditLog('Product SEO Updated', productId, `Updated title/meta/slug (${patch.slug})`);
      notify('SEO metadata updated in preview session.', 'success');
    },
    [appendAuditLog, notify]
  );

  const updateProductFileMeta = useCallback(
    (
      productId: string,
      meta: { fileSize: string; pdfSourceType?: 'url' | 'upload'; pdfFileName?: string; hasPdfAttached: boolean }
    ) => {
      setProducts((prev) =>
        prev.map((p) =>
          p.id === productId
            ? {
                ...p,
                fileSize: meta.fileSize,
                pdfSourceType: meta.pdfSourceType,
                pdfFileName: meta.pdfFileName,
                hasPdfAttached: meta.hasPdfAttached,
                lastUpdated: new Date().toISOString().slice(0, 10),
              }
            : p
        )
      );
      appendAuditLog(
        meta.hasPdfAttached ? 'PDF Source Updated' : 'PDF Source Removed',
        productId,
        meta.hasPdfAttached
          ? `${meta.pdfSourceType === 'url' ? 'External HTTPS URL' : 'Uploaded PDF'} (${meta.pdfFileName || meta.fileSize})`
          : 'Detached PDF source from product'
      );
    },
    [appendAuditLog]
  );

  const deleteProduct = useCallback(
    (productId: string) => {
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      appendAuditLog('Product Archived/Removed', productId, 'Removed from active catalog');
      notify('Product removed.', 'info');
    },
    [appendAuditLog, notify]
  );

  const addCategory = useCallback(
    (cat: Category) => {
      setCategories((prev) => [...prev, cat]);
      appendAuditLog('Category Added', cat.name, `Slug: ${cat.slug}`);
      notify(`Category "${cat.name}" added.`, 'success');
    },
    [appendAuditLog, notify]
  );

  const toggleCategoryStatus = useCallback(
    (catId: string) => {
      setCategories((prev) =>
        prev.map((c) => (c.id === catId ? { ...c, status: c.status === 'active' ? 'disabled' : 'active' } : c))
      );
    },
    []
  );

  const addCoupon = useCallback(
    (coupon: Coupon) => {
      setCoupons((prev) => [coupon, ...prev]);
      appendAuditLog('Coupon Created', coupon.code, coupon.description);
      notify(`Coupon ${coupon.code} saved.`, 'success');
    },
    [appendAuditLog, notify]
  );

  const toggleCoupon = useCallback((code: string) => {
    setCoupons((prev) => prev.map((c) => (c.code === code ? { ...c, active: !c.active } : c)));
  }, []);

  const revokeEntitlement = useCallback(
    (entitlementId: string, reason: string) => {
      setEntitlements((prev) =>
        prev.map((e) => (e.id === entitlementId ? { ...e, revoked: true, revokeReason: reason } : e))
      );
      appendAuditLog('Entitlement Revoked', entitlementId, reason);
      notify('Download access revoked.', 'info');
    },
    [appendAuditLog, notify]
  );

  const resetEntitlementDownloads = useCallback(
    (entitlementId: string) => {
      setEntitlements((prev) =>
        prev.map((e) => (e.id === entitlementId ? { ...e, downloadsUsed: 0, revoked: false } : e))
      );
      appendAuditLog('Download Count Reset', entitlementId, 'Reset to 0 used');
      notify('Download allowance reset.', 'success');
    },
    [appendAuditLog, notify]
  );

  const processRefund = useCallback(
    (orderId: string) => {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId ? { ...o, paymentStatus: 'refunded', updatedAt: new Date().toISOString() } : o
        )
      );
      setEntitlements((prev) =>
        prev.map((e) => (e.orderId === orderId ? { ...e, revoked: true, revokeReason: 'Order refunded' } : e))
      );
      appendAuditLog('Refund Processed', orderId, 'Order marked refunded and future downloads revoked.');
      notify(`Refund recorded for ${orderId}. Future downloads revoked.`, 'info');
    },
    [appendAuditLog, notify]
  );

  const toggleAutomation = useCallback((jobId: string) => {
    setAutomations((prev) => prev.map((j) => (j.id === jobId ? { ...j, enabled: !j.enabled } : j)));
  }, []);

  const runAutomationNow = useCallback(
    (jobId: string) => {
      setAutomations((prev) =>
        prev.map((j) =>
          j.id === jobId
            ? {
                ...j,
                lastRun: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
                status: 'completed',
                quotaUsed: Math.min(j.quotaLimit, j.quotaUsed + 1),
              }
            : j
        )
      );
      appendAuditLog('Automation Run', jobId, 'Executed manually in preview mode.');
      notify('Automation job executed successfully.', 'success');
    },
    [appendAuditLog, notify]
  );

  const createSupportTicket = useCallback(
    (input: { category: TicketCategory; subject: string; message: string; orderId?: string }) => {
      const id = `TKT-${Math.floor(400 + Math.random() * 500)}`;
      const now = new Date().toISOString();
      setTickets((prev) => [
        {
          id,
          userId: session?.uid || 'guest',
          userEmail: session?.email || 'guest@netoday.in',
          orderId: input.orderId,
          category: input.category,
          subject: input.subject,
          message: input.message,
          status: 'open',
          createdAt: now,
          updatedAt: now,
        },
        ...prev,
      ]);
      notify(`Support ticket ${id} submitted.`, 'success');
    },
    [session, notify]
  );

  const updateTicketStatus = useCallback(
    (ticketId: string, status: SupportTicket['status'], response?: string) => {
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId ? { ...t, status, response: response ?? t.response, updatedAt: new Date().toISOString() } : t
        )
      );
      notify(`Ticket ${ticketId} updated to ${status}.`, 'success');
    },
    [notify]
  );

  const submitToReviewQueue = useCallback(
    (item: ReviewQueueItem) => {
      setReviewQueue((prev) => [item, ...prev]);
      notify('Draft submitted to Product Review Queue for human approval.', 'success');
    },
    [notify]
  );

  const updateReviewItem = useCallback(
    (id: string, status: ReviewQueueItem['status']) => {
      setReviewQueue((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
      appendAuditLog('Review Decision', id, `Status set to ${status}`);
      notify(`Review item marked ${status.replace('_', ' ')}.`, 'success');
    },
    [appendAuditLog, notify]
  );

  const updateEmailTemplate = useCallback(
    (id: string, subject: string, body: string, enabled: boolean) => {
      setEmailTemplates((prev) =>
        prev.map((t) => (t.id === id ? { ...t, subject, body, enabled, lastUpdated: new Date().toISOString().slice(0, 10) } : t))
      );
      notify('Email template updated.', 'success');
    },
    [notify]
  );

  const updateSettings = useCallback(
    (partial: Partial<WebsiteSettings>) => {
      setSettings((prev) => ({ ...prev, ...partial }));
      appendAuditLog('Settings Updated', 'websiteSettings', Object.keys(partial).join(', '));
      notify('Store settings updated.', 'success');
    },
    [appendAuditLog, notify]
  );

  const saveMockTestAttempt = useCallback((attempt: MockTestAttempt) => {
    setMockTestAttempts((prev) => [attempt, ...prev].slice(0, 50));
  }, []);

  const addMockTest = useCallback(
    (test: MockTest) => {
      setMockTests((prev) => [test, ...prev]);
      appendAuditLog('Mock Test Created', test.title, `${test.examCategory} · ${test.durationMinutes} min`);
      notify(`Created mock test "${test.title}".`, 'success');
    },
    [appendAuditLog, notify]
  );

  const toggleMockTestPublished = useCallback(
    (testId: string) => {
      setMockTests((prev) =>
        prev.map((t) =>
          t.id === testId
            ? { ...t, published: !t.published, updatedAt: new Date().toISOString().slice(0, 10) }
            : t
        )
      );
      appendAuditLog('Mock Test Visibility Updated', testId, 'Toggled published status');
    },
    [appendAuditLog]
  );

  const deleteMockTest = useCallback(
    (testId: string) => {
      setMockTests((prev) => prev.filter((t) => t.id !== testId));
      appendAuditLog('Mock Test Deleted', testId, 'Removed from mock tests list');
      notify('Mock test removed.', 'info');
    },
    [appendAuditLog, notify]
  );

  const addMockTestQuestion = useCallback(
    (testId: string, question: MockTestQuestion) => {
      setMockTests((prev) =>
        prev.map((t) =>
          t.id === testId
            ? {
                ...t,
                questions: [...t.questions, question],
                updatedAt: new Date().toISOString().slice(0, 10),
              }
            : t
        )
      );
      appendAuditLog('Mock Question Added', testId, question.subject);
      notify('Question added to mock test.', 'success');
    },
    [appendAuditLog, notify]
  );

  const deleteMockTestQuestion = useCallback(
    (testId: string, questionId: string) => {
      setMockTests((prev) =>
        prev.map((t) =>
          t.id === testId
            ? {
                ...t,
                questions: t.questions.filter((q) => q.id !== questionId),
                updatedAt: new Date().toISOString().slice(0, 10),
              }
            : t
        )
      );
      notify('Question removed.', 'info');
    },
    [notify]
  );

  const toggleDarkMode = useCallback(() => setDarkMode((d) => !d), []);
  const dismissAnnouncement = useCallback(() => setAnnouncementDismissed(true), []);

  const value = useMemo<StoreContextValue>(
    () => ({
      route,
      navigate,
      darkMode,
      toggleDarkMode,
      cartDrawerOpen,
      setCartDrawerOpen,
      announcementDismissed,
      dismissAnnouncement,
      toasts,
      notify,
      dismissToast,
      authReady,
      firebaseUser,
      session,
      loginWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resendVerificationEmail,
      resetPassword,
      deleteAccount,
      enterDemoCustomerSession,
      enterDemoAdminSession,
      logout,
      updateCustomerProfile,
      categories,
      products,
      productsLoadState,
      categoriesLoadState,
      cart,
      cartChecking,
      cartHasHiddenItems,
      retryCart,
      removeHiddenCartItems,
      wishlist,
      orders,
      entitlements,
      downloadLogs,
      coupons,
      tickets,
      emailTemplates,
      emailLogs,
      automations,
      reviewQueue,
      blogArticles,
      mockTests,
      mockTestAttempts,
      auditLogs,
      settings,
      integrationStatus,
      siteConfig,
      activeCampaigns,
      refreshSiteConfig,
      addToCart,
      buyNow,
      removeFromCart,
      clearCart,
      toggleWishlist,
      recordCompletedOrder,
      requestSecureDownload,
      addProduct,
      updateProductStatus,
      updateProductSeo,
      updateProductFileMeta,
      deleteProduct,
      addCategory,
      toggleCategoryStatus,
      addCoupon,
      toggleCoupon,
      revokeEntitlement,
      resetEntitlementDownloads,
      processRefund,
      toggleAutomation,
      runAutomationNow,
      createSupportTicket,
      updateTicketStatus,
      submitToReviewQueue,
      updateReviewItem,
      updateEmailTemplate,
      updateSettings,
      appendAuditLog,
      saveMockTestAttempt,
      addMockTest,
      toggleMockTestPublished,
      deleteMockTest,
      addMockTestQuestion,
      deleteMockTestQuestion,
    }),
    [
      route,
      navigate,
      darkMode,
      toggleDarkMode,
      cartDrawerOpen,
      announcementDismissed,
      dismissAnnouncement,
      toasts,
      notify,
      dismissToast,
      authReady,
      firebaseUser,
      session,
      loginWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resendVerificationEmail,
      resetPassword,
      deleteAccount,
      enterDemoCustomerSession,
      enterDemoAdminSession,
      logout,
      updateCustomerProfile,
      categories,
      products,
      productsLoadState,
      categoriesLoadState,
      cart,
      cartChecking,
      cartHasHiddenItems,
      retryCart,
      removeHiddenCartItems,
      wishlist,
      orders,
      entitlements,
      downloadLogs,
      coupons,
      tickets,
      emailTemplates,
      emailLogs,
      automations,
      reviewQueue,
      blogArticles,
      mockTests,
      mockTestAttempts,
      auditLogs,
      settings,
      integrationStatus,
      siteConfig,
      activeCampaigns,
      refreshSiteConfig,
      addToCart,
      buyNow,
      removeFromCart,
      clearCart,
      toggleWishlist,
      recordCompletedOrder,
      requestSecureDownload,
      addProduct,
      updateProductStatus,
      updateProductSeo,
      updateProductFileMeta,
      deleteProduct,
      addCategory,
      toggleCategoryStatus,
      addCoupon,
      toggleCoupon,
      revokeEntitlement,
      resetEntitlementDownloads,
      processRefund,
      toggleAutomation,
      runAutomationNow,
      createSupportTicket,
      updateTicketStatus,
      submitToReviewQueue,
      updateReviewItem,
      updateEmailTemplate,
      updateSettings,
      appendAuditLog,
      saveMockTestAttempt,
      addMockTest,
      toggleMockTestPublished,
      deleteMockTest,
      addMockTestQuestion,
      deleteMockTestQuestion,
    ]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
