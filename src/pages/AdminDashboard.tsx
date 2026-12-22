import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Package,
  FolderTree,
  Sparkles,
  ClipboardCheck,
  ShoppingCart,
  Users,
  Download,
  Tag,
  Workflow,
  Mail,
  LifeBuoy,
  Shield,
  Sliders,
  FileSearch,
  Play,
  FileDown,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  ArrowLeft,
  Moon,
  Sun,
  Globe,
  Link2,
  Upload,
  CheckCircle2,
  FileCheck2,
  LayoutTemplate,
  Palette,
  Megaphone,
  ShieldCheck,
  Copy,
  FileText,
  ListTree,
  Image as ImageIcon,
  FileQuestion,
  CreditCard,
  Bell,
  UserCheck,
  CheckSquare,
  ArrowRight,
  Activity,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { AppLink } from '../components/AppLink';
import { AdminSeoManager } from '../components/AdminSeoManager';
import { AdminMockTestsPanel } from '../components/AdminMockTestsPanel';
import { AdminSiteBuilder } from '../components/AdminSiteBuilder';
import { AdminAppearancePanel } from '../components/AdminAppearancePanel';
import { AdminMarketingPanel } from '../components/AdminMarketingPanel';
import { AdminRbacPanel } from '../components/AdminRbacPanel';
import { AdminVerificationPanel } from '../components/AdminVerificationPanel';
import { AdminProfilePanel } from '../components/AdminProfilePanel';
import { AdminQuestionBankPanel } from '../components/AdminQuestionBankPanel';
import { AdminPaymentsPanel } from '../components/AdminPaymentsPanel';
import { AdminPhase2Placeholder } from '../components/AdminPhase2Placeholder';
import { fetchSecurityLogs, fetchVerifications } from '../lib/adminApi';
import type { SecurityEventLog } from '../shared/siteBuilder';
import {
  AdminPdfSourceModal,
  fetchAllAdminPdfs,
  saveAdminPdfUrl,
  uploadAdminPdfFile,
} from '../components/AdminPdfSourcePanel';
import { REVENUE_CHART_DATA, formatINR } from '../data/catalog';
import {
  formatFileSize,
  MAX_PDF_UPLOAD_BYTES,
  validateExternalPdfUrl,
  type ProductPdfSummary,
} from '../shared/pdfSource';
import type { ProductStatus, UserRole } from '../types/store';

const AdminCharts = lazy(() => import('../components/AdminCharts'));

type AdminSection =
  | 'overview'
  | 'website-builder'
  | 'appearance'
  | 'pages'
  | 'menus'
  | 'media'
  | 'products'
  | 'categories'
  | 'mock-tests'
  | 'question-bank'
  | 'orders'
  | 'payments'
  | 'customers'
  | 'verifications'
  | 'coupons'
  | 'notifications'
  | 'seo'
  | 'rbac'
  | 'audit'
  | 'settings'
  | 'profile'
  | 'marketing'
  | 'ai-studio'
  | 'review-queue'
  | 'downloads'
  | 'automation'
  | 'emails'
  | 'support'
  | 'integrations';

const STAFF_ROLES: UserRole[] = [
  'super_admin',
  'admin',
  'product_editor',
  'content_reviewer',
  'marketing_manager',
  'customer_support',
  'finance_manager',
];

const ALL_SECTIONS: AdminSection[] = [
  'overview',
  'website-builder',
  'appearance',
  'pages',
  'menus',
  'media',
  'products',
  'categories',
  'mock-tests',
  'question-bank',
  'orders',
  'payments',
  'customers',
  'verifications',
  'coupons',
  'notifications',
  'seo',
  'rbac',
  'audit',
  'settings',
  'profile',
  'marketing',
  'ai-studio',
  'review-queue',
  'downloads',
  'automation',
  'emails',
  'support',
  'integrations',
];

export const AdminDashboard: React.FC<{ initialSection?: string }> = ({ initialSection = 'overview' }) => {
  const {
    session,
    firebaseUser,
    enterDemoAdminSession,
    loginWithGoogle,
    navigate,
    darkMode,
    toggleDarkMode,
    products,
    categories,
    mockTests,
    orders,
    entitlements,
    downloadLogs,
    coupons,
    automations,
    emailTemplates,
    emailLogs,
    tickets,
    reviewQueue,
    auditLogs,
    settings,
    integrationStatus,
    addProduct,
    updateProductStatus,
    updateProductFileMeta,
    addCategory,
    toggleCategoryStatus,
    addCoupon,
    toggleCoupon,
    processRefund,
    resetEntitlementDownloads,
    revokeEntitlement,
    toggleAutomation,
    runAutomationNow,
    updateTicketStatus,
    submitToReviewQueue,
    updateReviewItem,
    updateEmailTemplate,
    updateSettings,
    notify,
  } = useStore();

  const [section, setSection] = useState<AdminSection>(
    (ALL_SECTIONS.includes(initialSection as AdminSection) ? initialSection : 'overview') as AdminSection
  );

  useEffect(() => {
    const resolved = (ALL_SECTIONS.includes(initialSection as AdminSection) ? initialSection : 'overview') as AdminSection;
    setSection(resolved);
  }, [initialSection]);

  const selectSection = (next: AdminSection) => {
    setSection(next);
    navigate({ page: 'admin', section: next });
  };

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Product form
  const [newTitle, setNewTitle] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('cat-tripura-gk');
  const [newPriceRupees, setNewPriceRupees] = useState('99');
  const [newPages, setNewPages] = useState('100');
  const [newPdfMode, setNewPdfMode] = useState<'none' | 'url' | 'upload'>('none');
  const [newPdfUrl, setNewPdfUrl] = useState('');
  const [newPdfFile, setNewPdfFile] = useState<File | null>(null);
  const [creatingProduct, setCreatingProduct] = useState(false);

  // Server-backed PDF source registry (private URLs never stored in public product catalog)
  const [pdfSources, setPdfSources] = useState<Record<string, ProductPdfSummary>>({});
  const [pdfModalProduct, setPdfModalProduct] = useState<{ id: string; title: string } | null>(null);

  // Category form
  const [catName, setCatName] = useState('');

  // Coupon form
  const [couponCode, setCouponCode] = useState('');
  const [couponValue, setCouponValue] = useState('15');
  const [couponType, setCouponType] = useState<'percentage' | 'fixed'>('percentage');

  // AI Product Studio
  const [aiType, setAiType] = useState('mcq_set');
  const [aiTopic, setAiTopic] = useState('Tripura Geography & Rivers');
  const [aiSyllabus, setAiSyllabus] = useState('TPSC & JRBT Prelims syllabus');
  const [aiLanguage, setAiLanguage] = useState<'English' | 'Bengali' | 'Hindi' | 'Kokborok'>('English');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiDraft, setAiDraft] = useState('');
  const [aiDupes, setAiDupes] = useState(0);

  // Email template editor
  const [selectedTplId, setSelectedTplId] = useState(emailTemplates[0]?.id || '');

  // Customer directory derived from actual order records
  const customers = useMemo(() => {
    const map = new Map<
      string,
      { email: string; name: string; state: string; orders: number; captured: number; spentPaise: number; lastOrder: string }
    >();
    orders.forEach((o) => {
      const existing = map.get(o.userEmail);
      const isCaptured = o.paymentStatus === 'captured';
      if (!existing) {
        map.set(o.userEmail, {
          email: o.userEmail,
          name: o.userName,
          state: o.userState || 'India',
          orders: 1,
          captured: isCaptured ? 1 : 0,
          spentPaise: isCaptured ? o.totalPaise : 0,
          lastOrder: o.createdAt.slice(0, 10),
        });
      } else {
        existing.orders += 1;
        if (isCaptured) {
          existing.captured += 1;
          existing.spentPaise += o.totalPaise;
        }
        if (o.createdAt.slice(0, 10) > existing.lastOrder) {
          existing.lastOrder = o.createdAt.slice(0, 10);
        }
      }
    });
    return Array.from(map.values()).sort((a, b) => b.spentPaise - a.spentPaise);
  }, [orders]);

  // RBAC guard
  const hasAdminAccess = Boolean(session && STAFF_ROLES.includes(session.role));

  const [pendingVerificationsCount, setPendingVerificationsCount] = useState(0);
  const [serverSecurityLogs, setServerSecurityLogs] = useState<SecurityEventLog[]>([]);

  useEffect(() => {
    if (!hasAdminAccess) return;
    let active = true;
    fetchAllAdminPdfs(firebaseUser)
      .then((map) => {
        if (active) setPdfSources(map);
      })
      .catch(() => {
        // Keep current UI state on transient preview error
      });
    fetchVerifications(firebaseUser)
      .then((res) => {
        if (active && res.ok) {
          setPendingVerificationsCount(
            res.items.filter((i) => i.status === 'pending' || i.status === 'restored').length
          );
        }
      })
      .catch(() => {});
    fetchSecurityLogs(firebaseUser)
      .then((res) => {
        if (active && res.ok) {
          setServerSecurityLogs(res.logs);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [hasAdminAccess, firebaseUser]);

  const handlePdfSourceSaved = (productId: string, pdf: ProductPdfSummary | null) => {
    setPdfSources((prev) => {
      const next = { ...prev };
      if (pdf) next[productId] = pdf;
      else delete next[productId];
      return next;
    });
    if (pdf) {
      updateProductFileMeta(productId, {
        fileSize: pdf.sizeLabel,
        pdfSourceType: pdf.sourceType,
        pdfFileName: pdf.fileName,
        hasPdfAttached: true,
      });
    } else {
      updateProductFileMeta(productId, {
        fileSize: 'Pending Upload',
        hasPdfAttached: false,
      });
    }
  };

  if (!hasAdminAccess) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-4 py-20 text-center">
        <div className="w-full max-w-md border border-[#0B132B]/12 bg-white p-10 space-y-5 dark:border-white/12 dark:bg-[#0E1833]">
          <Lock className="mx-auto h-9 w-9 text-[#8C6D14] dark:text-[#D4AF37]" strokeWidth={1.6} />
          <div>
            <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
              Restricted Access
            </p>
            <h1 className="font-editorial mt-1 text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              Super Admin Console
            </h1>
          </div>
          <p className="text-sm leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
            Access is verified against your authenticated role before loading store controls, revenue ledgers, or private PDF storage settings.
          </p>
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={loginWithGoogle}
              className="min-h-[44px] w-full bg-[#0B132B] px-5 py-2.5 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
            >
              Sign in with Google
            </button>
            <button
              type="button"
              onClick={enterDemoAdminSession}
              className="min-h-[44px] w-full border border-[#0B132B]/25 px-5 py-2.5 text-sm font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:border-white/25 dark:text-[#FAF9F6]"
            >
              Launch Demo Admin Preview
            </button>
            <AppLink
              to={{ page: 'home' }}
              className="pt-2 text-xs font-medium text-[#64748B] hover:text-[#0B132B] dark:hover:text-[#D4AF37]"
            >
              Return to Storefront
            </AppLink>
          </div>
        </div>
      </div>
    );
  }

  const capturedOrders = orders.filter((o) => o.paymentStatus === 'captured');
  const failedOrders = orders.filter((o) => o.paymentStatus === 'failed');
  const refundedOrders = orders.filter((o) => o.paymentStatus === 'refunded');
  const totalRevenuePaise = capturedOrders.reduce((s, o) => s + o.totalPaise, 0);
  const estimatedFeesPaise = Math.round(totalRevenuePaise * 0.02);
  const netRevenuePaise = totalRevenuePaise - estimatedFeesPaise;
  const totalDownloads = entitlements.reduce((s, e) => s + e.downloadsUsed, 0);
  const publishedProductsCount = products.filter((p) => p.status === 'published').length;
  const activeMockTestsCount = mockTests.filter((t) => t.published).length;
  const isDemo = (integrationStatus?.storeMode || 'demo') === 'demo';

  const coreNavItems: { id: AdminSection; label: string; icon: typeof LayoutDashboard; phase2?: boolean; badge?: number }[] = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'website-builder', label: 'Website Customizer', icon: LayoutTemplate },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'pages', label: 'Pages', icon: FileText, phase2: true },
    { id: 'menus', label: 'Navigation Menus', icon: ListTree, phase2: true },
    { id: 'media', label: 'Media Library', icon: ImageIcon, phase2: true },
    { id: 'products', label: 'Products', icon: Package },
    { id: 'categories', label: 'Categories', icon: FolderTree },
    { id: 'mock-tests', label: 'Mock Tests', icon: FileCheck2 },
    { id: 'question-bank', label: 'Question Bank', icon: FileQuestion },
    { id: 'orders', label: 'Orders', icon: ShoppingCart },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'verifications', label: 'Verification Centre', icon: CheckSquare, badge: pendingVerificationsCount || undefined },
    { id: 'coupons', label: 'Coupons', icon: Tag },
    { id: 'notifications', label: 'Notifications', icon: Bell, phase2: true },
    { id: 'seo', label: 'SEO Manager', icon: Globe },
    { id: 'rbac', label: 'Staff and Permissions', icon: ShieldCheck },
    { id: 'audit', label: 'Audit Logs', icon: FileSearch },
    { id: 'settings', label: 'System Settings', icon: Sliders },
  ];

  const extraNavItems: { id: AdminSection; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'marketing', label: 'Marketing & Popups', icon: Megaphone },
    { id: 'ai-studio', label: 'AI Product Studio', icon: Sparkles },
    { id: 'review-queue', label: 'Editorial Queue', icon: ClipboardCheck },
    { id: 'downloads', label: 'PDF Downloads', icon: Download },
    { id: 'emails', label: 'Email System', icon: Mail },
    { id: 'support', label: 'Support Tickets', icon: LifeBuoy },
    { id: 'automation', label: 'Automation & Quotas', icon: Workflow },
    { id: 'integrations', label: 'System Health', icon: Shield },
  ];

  const allNavItems = [
    ...coreNavItems,
    ...extraNavItems,
    { id: 'profile' as AdminSection, label: 'Admin Profile', icon: UserCheck },
  ];

  const handleGenerateAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiLoading(true);
    setAiDraft('');
    try {
      const res = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentType: aiType,
          topic: aiTopic.trim(),
          syllabus: aiSyllabus.trim(),
          language: aiLanguage,
        }),
      });
      const data = await res.json();
      if (res.ok && data.draft) {
        setAiDraft(data.draft);
        setAiDupes(data.duplicateWarnings || 0);
        notify('AI draft generated via Gemini (held for human review).', 'success');
      } else {
        notify(data.error || 'AI generation failed.', 'error');
      }
    } catch {
      notify('Unable to reach server AI endpoint.', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleDownloadDraftPdf = async () => {
    if (!aiDraft) return;
    try {
      const res = await fetch('/api/pdf/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: aiTopic || 'NEToday Draft Edition',
          category: 'AI Studio Draft',
          content: aiDraft,
        }),
      });
      if (!res.ok) {
        notify('Could not generate PDF preview.', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'netoday-draft-preview.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify('Draft A4 PDF preview downloaded.', 'success');
    } catch {
      notify('PDF generation error.', 'error');
    }
  };

  const activeLabel = allNavItems.find((n) => n.id === section)?.label || 'Dashboard';

  const SidebarContent = (compact: boolean) => (
    <div className="flex h-full flex-col bg-[#0B132B] text-[#E6DFCE]">
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
        {!compact && (
          <AppLink
            to={{ page: 'home' }}
            className="font-editorial truncate text-lg font-semibold text-[#FAF9F6]"
          >
            NETDigital Admin
          </AppLink>
        )}
        <button
          type="button"
          onClick={() => setSidebarCollapsed((v) => !v)}
          aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:flex h-8 w-8 items-center justify-center text-[#94A3B8] transition-colors hover:text-[#D4AF37]"
        >
          {compact ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden flex h-8 w-8 items-center justify-center text-[#94A3B8] hover:text-[#D4AF37]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5 subtle-scroll" aria-label="Admin sections">
        {coreNavItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={compact ? item.label : undefined}
              onClick={() => {
                selectSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`group flex w-full items-center gap-3 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#162440] text-[#D4AF37]'
                  : 'text-[#CBD5E1] hover:bg-white/5 hover:text-[#FAF9F6]'
              } ${compact ? 'justify-center' : ''}`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${active ? 'text-[#D4AF37]' : 'text-[#94A3B8] group-hover:text-[#D4AF37]'}`}
                strokeWidth={active ? 2 : 1.75}
              />
              {!compact && <span className="truncate">{item.label}</span>}
              {!compact && item.phase2 && (
                <span className="ml-auto border border-white/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#94A3B8]">
                  P2
                </span>
              )}
              {!compact && !item.phase2 && item.badge && (
                <span className="ml-auto bg-[#D4AF37] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#0B132B]">
                  {item.badge}
                </span>
              )}
              {!compact && !item.phase2 && !item.badge && active && (
                <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-[#D4AF37]" aria-hidden="true" />
              )}
            </button>
          );
        })}

        {!compact && (
          <div className="px-3 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
            More Tools
          </div>
        )}
        {extraNavItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={compact ? item.label : undefined}
              onClick={() => {
                selectSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`group flex w-full items-center gap-3 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#162440] text-[#D4AF37]'
                  : 'text-[#94A3B8] hover:bg-white/5 hover:text-[#FAF9F6]'
              } ${compact ? 'justify-center' : ''}`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${active ? 'text-[#D4AF37]' : 'text-[#64748B] group-hover:text-[#D4AF37]'}`}
                strokeWidth={active ? 2 : 1.75}
              />
              {!compact && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3 space-y-1.5">
        <button
          type="button"
          onClick={() => {
            selectSection('profile');
            setMobileMenuOpen(false);
          }}
          className={`flex w-full items-center gap-2.5 px-2.5 py-2 text-left transition-colors ${
            section === 'profile' ? 'bg-[#162440] text-[#D4AF37]' : 'hover:bg-white/5'
          } ${compact ? 'justify-center' : ''}`}
          title="Admin Profile & Security"
        >
          <UserCheck className="h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
          {!compact && (
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-[#FAF9F6]">{session?.email}</p>
              <p className="text-[11px] capitalize text-[#D4AF37]">{session?.role.replace('_', ' ')} · Profile</p>
            </div>
          )}
        </button>
        <AppLink
          to={{ page: 'home' }}
          className={`flex w-full items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-white/5 hover:text-[#D4AF37] ${
            compact ? 'justify-center' : ''
          }`}
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          {!compact && <span>Back to Store</span>}
        </AppLink>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#FAF9F6] text-[#0B132B] dark:bg-[#070D1F] dark:text-[#F4F2EC]">
      {/* Desktop Collapsible Midnight Navy Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-white/10 transition-[width] duration-200 sticky top-0 h-screen ${
          sidebarCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        {SidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#0B132B]/60 backdrop-blur-[2px]" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 h-full w-64">{SidebarContent(false)}</div>
        </div>
      )}

      {/* Workspace Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#0B132B]/10 bg-[#FAF9F6]/95 px-4 backdrop-blur-md sm:px-6 lg:px-8 dark:border-white/10 dark:bg-[#070D1F]/95">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden flex h-9 w-9 items-center justify-center text-[#0B132B] dark:text-[#FAF9F6]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Super Admin / {activeLabel}
              </p>
              <h1 className="font-editorial truncate text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                {activeLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden sm:inline text-xs font-medium text-[#8C6D14] dark:text-[#D4AF37] whitespace-nowrap">
              {isDemo ? 'Sample Data (Demo Mode)' : 'Live Production Mode'}
            </span>
            <button
              type="button"
              onClick={() => selectSection('profile')}
              aria-label="Admin Profile"
              className="flex h-9 w-9 items-center justify-center border border-[#0B132B]/15 text-[#0B132B] hover:border-[#D4AF37] dark:border-white/15 dark:text-[#FAF9F6]"
            >
              <UserCheck className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Toggle theme"
              className="flex h-9 w-9 items-center justify-center border border-[#0B132B]/15 text-[#0B132B] hover:border-[#D4AF37] dark:border-white/15 dark:text-[#FAF9F6]"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:p-6 lg:p-8 space-y-6">
          {/* OVERVIEW / DASHBOARD */}
          {section === 'overview' && (
            <div className="space-y-6">
              {/* Primary Phase 1 KPIs */}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
                {[
                  { label: isDemo ? 'Total Revenue (Sample)' : 'Total Revenue', val: formatINR(totalRevenuePaise), sub: `Net est. ${formatINR(netRevenuePaise)} · Fees ~${formatINR(estimatedFeesPaise)}` },
                  { label: 'Total Orders', val: `${orders.length}`, sub: `${capturedOrders.length} captured · ${failedOrders.length} failed · ${refundedOrders.length} refunded` },
                  { label: 'Total Customers', val: `${customers.length}`, sub: `${totalDownloads} PDF downloads delivered` },
                  { label: 'Published Products', val: `${publishedProductsCount}`, sub: `${products.length} total editions in catalog` },
                  { label: 'Active Mock Tests', val: `${activeMockTestsCount}`, sub: `${mockTests.reduce((s, t) => s + t.questions.length, 0)} questions indexed` },
                  { label: 'Pending Verifications', val: `${pendingVerificationsCount}`, sub: `${reviewQueue.filter((r) => r.status === 'under_review').length} editorial drafts waiting` },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]"
                  >
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{m.label}</p>
                    <p className="font-editorial mt-2 text-2xl font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">
                      {m.val}
                    </p>
                    <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">{m.sub}</p>
                  </div>
                ))}
              </div>

              {/* Quick Action Shortcuts */}
              <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.1em] text-[#64748B] dark:text-[#94A3B8]">
                  Quick Actions
                </h2>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    { label: 'Manage Products', target: 'products' as AdminSection, icon: Package },
                    { label: 'Website Builder', target: 'website-builder' as AdminSection, icon: LayoutTemplate },
                    { label: 'Verification Centre', target: 'verifications' as AdminSection, icon: CheckSquare },
                    { label: 'Mock Tests', target: 'mock-tests' as AdminSection, icon: FileCheck2 },
                    { label: 'Staff & Permissions', target: 'rbac' as AdminSection, icon: ShieldCheck },
                    { label: 'My Profile', target: 'profile' as AdminSection, icon: UserCheck },
                  ].map((qa) => {
                    const Icon = qa.icon;
                    return (
                      <button
                        key={qa.label}
                        type="button"
                        onClick={() => selectSection(qa.target)}
                        className="flex min-h-[48px] flex-col items-start justify-between gap-2 border border-[#0B132B]/12 bg-[#FAF9F6] p-3 text-left text-xs font-semibold text-[#0B132B] transition-colors hover:border-[#D4AF37] dark:border-white/12 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                      >
                        <Icon className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                        <span>{qa.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <Suspense
                fallback={
                  <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
                    <div className="skeleton h-64 border border-[#0B132B]/10 bg-white/70 lg:col-span-8 dark:border-white/10 dark:bg-[#0E1833]/50" />
                    <div className="skeleton h-64 border border-[#0B132B]/10 bg-white/70 lg:col-span-4 dark:border-white/10 dark:bg-[#0E1833]/50" />
                  </div>
                }
              >
                <AdminCharts data={REVENUE_CHART_DATA} isDemo={isDemo} />
              </Suspense>

              {/* Recent Transactions & System Health */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="overflow-x-auto border border-[#0B132B]/10 bg-white lg:col-span-8 dark:border-white/10 dark:bg-[#0E1833]">
                  <div className="flex items-center justify-between border-b border-[#0B132B]/10 px-5 py-3.5 dark:border-white/10">
                    <h2 className="text-sm font-semibold">Recent Transactions</h2>
                    <button
                      type="button"
                      onClick={() => selectSection('payments')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                    >
                      <span>View Ledger</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead className="border-b border-[#0B132B]/8 text-[#64748B] dark:border-white/10">
                      <tr>
                        <th className="px-5 py-2.5 font-medium">Order</th>
                        <th className="px-5 py-2.5 font-medium">Customer</th>
                        <th className="px-5 py-2.5 font-medium">Amount</th>
                        <th className="px-5 py-2.5 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                      {orders.slice(0, 6).map((o) => (
                        <tr key={o.id}>
                          <td className="px-5 py-2.5 font-mono">{o.invoiceNumber || o.id}</td>
                          <td className="px-5 py-2.5">{o.userName}</td>
                          <td className="px-5 py-2.5 font-semibold tabular-nums">{formatINR(o.totalPaise)}</td>
                          <td className="px-5 py-2.5 capitalize">{o.paymentStatus}</td>
                        </tr>
                      ))}
                      {orders.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-5 py-6 text-center text-[#64748B]">
                            No transactions recorded yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="border border-[#0B132B]/10 bg-white p-5 space-y-3 lg:col-span-4 dark:border-white/10 dark:bg-[#0E1833]">
                  <div className="flex items-center justify-between border-b border-[#0B132B]/10 pb-3 dark:border-white/10">
                    <div className="flex items-center gap-2">
                      <Activity className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                      <h2 className="text-sm font-semibold">System Health</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectSection('integrations')}
                      className="text-xs font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                    >
                      Details
                    </button>
                  </div>
                  <div className="space-y-2 text-xs">
                    {[
                      { label: 'Database (Supabase)', ready: Boolean(integrationStatus?.supabaseConfigured) },
                      { label: `Razorpay (${integrationStatus?.razorpayMode || 'test'})`, ready: Boolean(integrationStatus?.razorpayConfigured) },
                      { label: 'Cloudflare R2 Storage', ready: Boolean(integrationStatus?.r2Bound) },
                      { label: 'Email (Resend)', ready: Boolean(integrationStatus?.resendConfigured || integrationStatus?.emailConfigured) },
                      { label: 'Preview Firestore', ready: Boolean(integrationStatus?.firebaseConfigured) },
                    ].map((s) => (
                      <div key={s.label} className="flex items-center justify-between border border-[#0B132B]/8 px-3 py-2 dark:border-white/10">
                        <span>{s.label}</span>
                        <span className={s.ready ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'font-semibold text-[#8C6D14] dark:text-[#F9D978]'}>
                          {s.ready ? 'Ready' : 'Pending'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Recent Administrative Activity */}
              <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
                <div className="flex items-center justify-between border-b border-[#0B132B]/10 px-5 py-3.5 dark:border-white/10">
                  <h2 className="text-sm font-semibold">Recent Administrative Activity</h2>
                  <button
                    type="button"
                    onClick={() => selectSection('audit')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                  >
                    <span>Full Audit Log</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead className="border-b border-[#0B132B]/8 text-[#64748B] dark:border-white/10">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Timestamp</th>
                      <th className="px-5 py-2.5 font-medium">Actor</th>
                      <th className="px-5 py-2.5 font-medium">Action</th>
                      <th className="px-5 py-2.5 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                    {[
                      ...serverSecurityLogs.map((l) => ({
                        id: `srv-${l.id}`,
                        at: l.createdAt,
                        actor: l.actorEmail,
                        action: l.eventType,
                        details: l.details,
                      })),
                      ...auditLogs.map((a) => ({
                        id: `aud-${a.id}`,
                        at: a.createdAt,
                        actor: a.actorEmail,
                        action: a.action,
                        details: a.details,
                      })),
                    ]
                      .slice(0, 6)
                      .map((row) => (
                        <tr key={row.id}>
                          <td className="px-5 py-2.5 font-mono text-[#64748B]">
                            {new Date(row.at).toLocaleString()}
                          </td>
                          <td className="px-5 py-2.5">{row.actor}</td>
                          <td className="px-5 py-2.5 font-semibold">{row.action}</td>
                          <td className="px-5 py-2.5 text-[#64748B] dark:text-[#CBD5E1]">{row.details}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PRODUCTS */}
          {section === 'products' && (
            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newTitle.trim() || creatingProduct) return;

                  if (newPdfMode === 'url') {
                    const check = validateExternalPdfUrl(newPdfUrl);
                    if (!check.ok) {
                      notify(check.error || 'Enter a valid https:// PDF URL link.', 'error');
                      return;
                    }
                  } else if (newPdfMode === 'upload') {
                    if (!newPdfFile) {
                      notify('Please choose a PDF file to upload.', 'error');
                      return;
                    }
                    if (newPdfFile.size > MAX_PDF_UPLOAD_BYTES) {
                      notify('PDF file must be 25 MB or smaller.', 'error');
                      return;
                    }
                  }

                  setCreatingProduct(true);
                  try {
                    const productId = `prod-${Date.now()}`;
                    const paise = Math.max(0, Math.round(Number(newPriceRupees) * 100));
                    const slug = newTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

                    let attached: ProductPdfSummary | null = null;
                    if (newPdfMode === 'url') {
                      const res = await saveAdminPdfUrl(firebaseUser, productId, newPdfUrl);
                      if (!res.ok || !res.pdf) {
                        notify(res.error || 'Could not attach PDF URL.', 'error');
                        return;
                      }
                      attached = res.pdf;
                    } else if (newPdfMode === 'upload' && newPdfFile) {
                      const res = await uploadAdminPdfFile(firebaseUser, productId, newPdfFile);
                      if (!res.ok || !res.pdf) {
                        notify(res.error || 'Could not upload PDF file.', 'error');
                        return;
                      }
                      attached = res.pdf;
                    }

                    addProduct({
                      id: productId,
                      title: newTitle.trim(),
                      slug,
                      categoryId: newCategoryId,
                      shortDescription: 'Draft edition created in admin console. Complete editorial review before publishing.',
                      fullDescription: attached
                        ? 'Draft product with PDF source attached. Complete editorial review before publishing.'
                        : 'Draft product awaiting verification and PDF link or file upload.',
                      regularPricePaise: paise,
                      discountedPricePaise: paise,
                      coverImage: '',
                      coverTheme: 'navy',
                      fileFormat: 'PDF (A4)',
                      fileSize: attached ? attached.sizeLabel : 'Pending Upload',
                      pages: Number(newPages) || 60,
                      language: 'English',
                      author: 'NEToday Editorial Team',
                      version: '0.1-draft',
                      lastUpdated: new Date().toISOString().slice(0, 10),
                      tags: ['Draft'],
                      seoTitle: `${newTitle.trim()} – NEToday Digital Store`,
                      metaDescription: 'Draft digital study resource.',
                      downloadLimit: 5,
                      accessDurationDays: 365,
                      featured: false,
                      bestseller: false,
                      isBundle: false,
                      isFree: paise === 0,
                      status: 'draft',
                      tableOfContents: ['01. Draft Overview'],
                      samplePreviewNote: 'Draft product — not visible to customers until published.',
                      pdfSourceType: attached?.sourceType,
                      pdfFileName: attached?.fileName,
                      hasPdfAttached: Boolean(attached),
                    });
                    if (attached) {
                      setPdfSources((prev) => ({ ...prev, [productId]: attached as ProductPdfSummary }));
                    }
                    setNewTitle('');
                    setNewPdfMode('none');
                    setNewPdfUrl('');
                    setNewPdfFile(null);
                  } finally {
                    setCreatingProduct(false);
                  }
                }}
                className="space-y-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="New edition title"
                    className="sm:col-span-2 min-h-[42px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
                  />
                  <select
                    value={newCategoryId}
                    onChange={(e) => setNewCategoryId(e.target.value)}
                    className="min-h-[42px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
                  >
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={newPriceRupees}
                    onChange={(e) => setNewPriceRupees(e.target.value)}
                    placeholder="INR"
                    className="min-h-[42px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
                  />
                  <input
                    type="number"
                    min={1}
                    value={newPages}
                    onChange={(e) => setNewPages(e.target.value)}
                    placeholder="Pages"
                    className="min-h-[42px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
                  />
                  <button
                    type="submit"
                    disabled={creatingProduct}
                    className="min-h-[42px] bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-60 dark:bg-[#D4AF37] dark:text-[#0B132B]"
                  >
                    {creatingProduct ? 'Saving...' : 'Create Draft'}
                  </button>
                </div>

                {/* PDF Source Option: External HTTPS Link or Direct PDF File Upload */}
                <div className="border-t border-[#0B132B]/10 pt-3.5 space-y-3 dark:border-white/10">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[#0B132B] dark:text-[#E6DFCE]">
                      PDF Source:
                    </span>
                    {(
                      [
                        { id: 'none', label: 'Attach Later' },
                        { id: 'upload', label: 'Upload PDF File', icon: Upload },
                        { id: 'url', label: 'PDF URL Link', icon: Link2 },
                      ] as const
                    ).map((opt) => {
                      const active = newPdfMode === opt.id;
                      const OptIcon = 'icon' in opt ? opt.icon : null;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setNewPdfMode(opt.id)}
                          className={`inline-flex min-h-[36px] items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#0B132B] bg-[#0B132B] text-[#FAF9F6] dark:border-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                              : 'border-[#0B132B]/20 bg-[#FAF9F6] text-[#64748B] hover:border-[#D4AF37] hover:text-[#0B132B] dark:border-white/20 dark:bg-[#0B132B] dark:text-[#B0BBD0]'
                          }`}
                        >
                          {OptIcon && <OptIcon className="h-3.5 w-3.5" />}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {newPdfMode === 'url' && (
                    <input
                      type="url"
                      required
                      value={newPdfUrl}
                      onChange={(e) => setNewPdfUrl(e.target.value)}
                      placeholder="https://example.com/books/new-edition.pdf"
                      className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
                    />
                  )}

                  {newPdfMode === 'upload' && (
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 border border-dashed border-[#0B132B]/30 bg-[#FAF9F6] px-4 py-2 text-xs font-medium text-[#0B132B] hover:border-[#D4AF37] dark:border-white/30 dark:bg-[#0B132B] dark:text-[#FAF9F6]">
                        <Upload className="h-3.5 w-3.5 text-[#8C6D14] dark:text-[#D4AF37]" />
                        <span>{newPdfFile ? newPdfFile.name : 'Choose PDF file (max 25 MB)'}</span>
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0] || null;
                            if (f && f.size > MAX_PDF_UPLOAD_BYTES) {
                              notify('PDF must be 25 MB or smaller.', 'error');
                              return;
                            }
                            setNewPdfFile(f);
                          }}
                        />
                      </label>
                      {newPdfFile && (
                        <span className="text-xs text-[#64748B] tabular-nums">
                          {formatFileSize(newPdfFile.size)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </form>

              <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="border-b border-[#0B132B]/10 text-xs text-[#64748B] dark:border-white/10">
                    <tr>
                      <th className="px-4 py-3 font-medium">Edition</th>
                      <th className="px-4 py-3 font-medium">Format</th>
                      <th className="px-4 py-3 font-medium">PDF Source</th>
                      <th className="px-4 py-3 text-right font-medium">Price</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                    {products.map((p) => {
                      const pdf = pdfSources[p.id];
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-3 font-medium">{p.title}</td>
                          <td className="px-4 py-3 text-xs text-[#64748B]">{p.fileFormat} · v{p.version}</td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              {pdf ? (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#059669] dark:text-emerald-400">
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                  <span>{pdf.sourceType === 'url' ? 'HTTPS Link' : `Uploaded (${pdf.sizeLabel})`}</span>
                                </span>
                              ) : (
                                <span className="text-xs text-[#64748B]">Not attached</span>
                              )}
                              <button
                                type="button"
                                onClick={() => setPdfModalProduct({ id: p.id, title: p.title })}
                                className="inline-flex items-center gap-1 border border-[#0B132B]/20 px-2.5 py-1 text-[11px] font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:border-white/20 dark:text-[#D4AF37]"
                              >
                                {pdf ? <Link2 className="h-3 w-3" /> : <Upload className="h-3 w-3" />}
                                <span>{pdf ? 'Manage PDF' : 'Link / Upload'}</span>
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            {formatINR(p.isFree ? 0 : p.discountedPricePaise)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <select
                                value={p.status}
                                onChange={(e) => updateProductStatus(p.id, e.target.value as ProductStatus)}
                                className="border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 py-1 text-xs capitalize dark:border-white/20 dark:bg-[#0B132B]"
                              >
                                <option value="draft">Draft</option>
                                <option value="under_review">Under Review</option>
                                <option value="approved">Approved</option>
                                <option value="published">Published</option>
                                <option value="archived">Archived</option>
                              </select>
                              <button
                                type="button"
                                title="Duplicate as draft"
                                onClick={() => {
                                  const ts = Date.now().toString(36);
                                  addProduct({
                                    ...p,
                                    id: `prod-${ts}`,
                                    title: `${p.title} (Copy)`,
                                    slug: `${p.slug}-copy-${ts.slice(-4)}`,
                                    status: 'draft',
                                    featured: false,
                                    bestseller: false,
                                    hasPdfAttached: false,
                                    lastUpdated: new Date().toISOString().slice(0, 10),
                                  });
                                }}
                                className="inline-flex items-center border border-[#0B132B]/20 p-1.5 text-[#64748B] hover:border-[#D4AF37] hover:text-[#0B132B] dark:border-white/20 dark:hover:text-[#D4AF37] cursor-pointer"
                              >
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* CATEGORIES */}
          {section === 'categories' && (
            <div className="space-y-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!catName.trim()) return;
                  const slug = catName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                  addCategory({
                    id: `cat-${Date.now()}`,
                    name: catName.trim(),
                    slug,
                    description: 'Custom exam category configured by admin.',
                    order: categories.length + 1,
                    status: 'active',
                  });
                  setCatName('');
                }}
                className="flex gap-3"
              >
                <input
                  type="text"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Add new category (e.g., Tripura Police)"
                  className="flex-1 border border-[#0B132B]/20 bg-white px-3.5 py-2.5 text-sm dark:border-white/20 dark:bg-[#0E1833]"
                />
                <button type="submit" className="bg-[#0B132B] px-5 py-2.5 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]">
                  Add Category
                </button>
              </form>
              <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#0B132B]/10 text-xs text-[#64748B] dark:border-white/10">
                    <tr>
                      <th className="px-4 py-3 font-medium">Name</th>
                      <th className="px-4 py-3 font-medium">Slug</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                    {categories.map((c) => (
                      <tr key={c.id}>
                        <td className="px-4 py-2.5 font-medium">{c.name}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-[#64748B]">{c.slug}</td>
                        <td className="px-4 py-2.5 capitalize text-xs">{c.status}</td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => toggleCategoryStatus(c.id)}
                            className="text-xs font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
                          >
                            {c.status === 'active' ? 'Disable' : 'Enable'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* AI PRODUCT STUDIO */}
          {section === 'ai-studio' && (
            <div className="space-y-6">
              <form
                onSubmit={handleGenerateAi}
                className="border border-[#0B132B]/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#0E1833]"
              >
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Powered by server-side Gemini API. Generated drafts enter the Review Queue for human fact-checking before publication.
                </p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium">Content Type</label>
                    <select
                      value={aiType}
                      onChange={(e) => setAiType(e.target.value)}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
                    >
                      <option value="mcq_set">MCQ Question Set &amp; Explanations</option>
                      <option value="ebook_outline">E-Book Outline</option>
                      <option value="study_notes">Study Notes</option>
                      <option value="exam_guide">Exam Preparation Guide</option>
                      <option value="resume_template">Resume Template Outline</option>
                      <option value="product_description">Product Description</option>
                      <option value="seo_metadata">SEO Metadata</option>
                      <option value="blog_article">Blog Article</option>
                      <option value="social_caption">Social Media Caption</option>
                      <option value="promo_email">Promotional Email Draft</option>
                      <option value="cover_prompt">Cover Design Prompt</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium">Topic</label>
                    <input
                      type="text"
                      required
                      value={aiTopic}
                      onChange={(e) => setAiTopic(e.target.value)}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium">Language</label>
                    <select
                      value={aiLanguage}
                      onChange={(e) => setAiLanguage(e.target.value as typeof aiLanguage)}
                      className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
                    >
                      <option value="English">English</option>
                      <option value="Bengali">Bengali</option>
                      <option value="Hindi">Hindi</option>
                      <option value="Kokborok">Kokborok</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">Syllabus / Editorial Requirements</label>
                  <textarea
                    rows={2}
                    value={aiSyllabus}
                    onChange={(e) => setAiSyllabus(e.target.value)}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={aiLoading}
                  className="flex items-center gap-2 bg-[#0B132B] px-5 py-2.5 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-60 dark:bg-[#D4AF37] dark:text-[#0B132B]"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{aiLoading ? 'Generating draft...' : 'Generate Draft'}</span>
                </button>
              </form>

              {aiDraft && (
                <div className="border border-[#0B132B]/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#0E1833]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm font-semibold">
                      Draft Output · Duplicate Warnings: {aiDupes}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadDraftPdf}
                        className="flex items-center gap-1.5 border border-[#0B132B]/20 px-3.5 py-1.5 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20"
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        <span>Preview A4 PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          submitToReviewQueue({
                            id: `rev-${Date.now()}`,
                            productTitle: aiTopic,
                            contentType: aiType.replace('_', ' '),
                            generatedAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
                            duplicateWarnings: aiDupes,
                            status: 'under_review',
                            sourceNote: 'Requires human verification of all factual claims before publication.',
                            previewText: aiDraft.slice(0, 260) + '...',
                          });
                          selectSection('review-queue');
                        }}
                        className="bg-[#059669] px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Send to Review Queue
                      </button>
                    </div>
                  </div>
                  <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap border border-[#0B132B]/8 bg-[#FAF9F6] p-4 text-xs leading-relaxed dark:border-white/10 dark:bg-[#0B132B] subtle-scroll">
                    {aiDraft}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* REVIEW QUEUE */}
          {section === 'review-queue' && (
            <div className="space-y-4">
              {reviewQueue.map((item) => (
                <div key={item.id} className="border border-[#0B132B]/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#0E1833]">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-editorial text-lg font-semibold">{item.productTitle}</h3>
                      <p className="text-xs text-[#64748B]">
                        {item.contentType} · {item.generatedAt} · Status: {item.status.replace('_', ' ')}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => updateReviewItem(item.id, 'approved')}
                        className="bg-[#059669] px-3.5 py-1.5 text-xs font-semibold text-white"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => updateReviewItem(item.id, 'changes_requested')}
                        className="border border-[#0B132B]/20 px-3.5 py-1.5 text-xs font-semibold dark:border-white/20"
                      >
                        Request Edits
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-[#8C6D14] dark:text-[#D4AF37]">{item.sourceNote}</p>
                  <p className="text-sm text-[#64748B] dark:text-[#B0BBD0]">{item.previewText}</p>
                </div>
              ))}
            </div>
          )}

          {/* ORDERS */}
          {section === 'orders' && (
            <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="border-b border-[#0B132B]/10 text-xs text-[#64748B] dark:border-white/10">
                  <tr>
                    <th className="px-4 py-3 font-medium">Order</th>
                    <th className="px-4 py-3 font-medium">Customer</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Amount</th>
                    <th className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="px-4 py-3 font-mono text-xs">{o.id}</td>
                      <td className="px-4 py-3 text-xs">{o.userName} · {o.userEmail}</td>
                      <td className="px-4 py-3 capitalize text-xs">{o.paymentStatus}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatINR(o.totalPaise)}</td>
                      <td className="px-4 py-3 text-right">
                        {o.paymentStatus === 'captured' && (
                          <button
                            type="button"
                            onClick={() => processRefund(o.id)}
                            className="text-xs font-medium text-rose-600 hover:underline"
                          >
                            Refund &amp; Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* CUSTOMERS */}
          {section === 'customers' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Aggregated from active order records ({customers.length} unique reader{customers.length === 1 ? '' : 's'}). {isDemo ? 'Showing sample data in Demo Mode.' : ''}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const esc = (v: string | number) => {
                      const s = String(v).replace(/"/g, '""');
                      return /^[=+\-@]/.test(s) ? `"'${s}"` : `"${s}"`;
                    };
                    const lines = [
                      'Name,Email,State,Captured Orders,Total Orders,Total Spent INR,Last Order',
                      ...customers.map((c) =>
                        [
                          esc(c.name),
                          esc(c.email),
                          esc(c.state),
                          esc(c.captured),
                          esc(c.orders),
                          esc((c.spentPaise / 100).toFixed(2)),
                          esc(c.lastOrder),
                        ].join(',')
                      ),
                    ];
                    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `netdigital-customers-${new Date().toISOString().slice(0, 10)}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                    notify('Exported customer directory CSV.', 'success');
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#0B132B]/20 bg-white px-3 py-1.5 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20 dark:bg-[#0E1833] cursor-pointer"
                >
                  <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
              </div>
              <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="border-b border-[#0B132B]/10 text-xs text-[#64748B] dark:border-white/10">
                    <tr>
                      <th className="px-4 py-3 font-medium">Reader</th>
                      <th className="px-4 py-3 font-medium">State</th>
                      <th className="px-4 py-3 text-right font-medium">Orders</th>
                      <th className="px-4 py-3 text-right font-medium">Total Spent</th>
                      <th className="px-4 py-3 text-right font-medium">Last Order</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                    {customers.map((c) => (
                      <tr key={c.email}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#0B132B] dark:text-[#FAF9F6]">{c.name}</p>
                          <p className="text-xs text-[#64748B]">{c.email}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#64748B]">{c.state}</td>
                        <td className="px-4 py-3 text-right text-xs tabular-nums">
                          {c.captured} captured / {c.orders} total
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatINR(c.spentPaise)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-[#64748B]">
                          {c.lastOrder}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PDF FILES & DOWNLOADS */}
          {section === 'downloads' && (
            <div className="space-y-6">
              <div className="border border-[#0B132B]/10 bg-white p-5 flex flex-wrap items-center justify-between gap-3 dark:border-white/10 dark:bg-[#0E1833]">
                <div>
                  <h2 className="text-sm font-semibold">Private Storage Bucket</h2>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Supabase private bucket <span className="font-mono font-semibold text-[#0B132B] dark:text-[#D4AF37]">{integrationStatus?.privateBucket || 'paid-pdfs'}</span> · Short-lived signed URLs bypass Worker CPU limits.
                  </p>
                </div>
                <span className="text-xs font-medium text-[#059669] dark:text-emerald-400">
                  Direct Signed Delivery
                </span>
              </div>

              {/* Product PDF Files & External Links Manager */}
              <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
                <div className="border-b border-[#0B132B]/10 px-4 py-3 dark:border-white/10">
                  <h3 className="text-sm font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                    Product PDF Files &amp; URL Links
                  </h3>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Attach either a private uploaded PDF (up to 25 MB) or a secure HTTPS PDF link for each edition.
                  </p>
                </div>
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="border-b border-[#0B132B]/10 text-xs text-[#64748B] dark:border-white/10">
                    <tr>
                      <th className="px-4 py-3 font-medium">Product Edition</th>
                      <th className="px-4 py-3 font-medium">Source Type</th>
                      <th className="px-4 py-3 font-medium">File / Link</th>
                      <th className="px-4 py-3 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                    {products.map((p) => {
                      const pdf = pdfSources[p.id];
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-3 font-medium">{p.title}</td>
                          <td className="px-4 py-3 text-xs">
                            {pdf ? (
                              <span className="font-semibold text-[#059669] dark:text-emerald-400">
                                {pdf.sourceType === 'url' ? 'HTTPS URL Link' : 'Uploaded PDF'}
                              </span>
                            ) : (
                              <span className="text-[#64748B]">Default Preview</span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#64748B] dark:text-[#B0BBD0]">
                            {pdf ? `${pdf.displayLabel} · ${pdf.sizeLabel}` : 'No custom PDF attached'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setPdfModalProduct({ id: p.id, title: p.title })}
                              className="inline-flex min-h-[34px] items-center gap-1.5 bg-[#0B132B] px-3 py-1.5 text-[11px] font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
                            >
                              {pdf ? <Link2 className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
                              <span>{pdf ? 'Manage / Replace' : 'Add URL or Upload'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="border-b border-[#0B132B]/10 text-xs text-[#64748B] dark:border-white/10">
                    <tr>
                      <th className="px-4 py-3 font-medium">Edition</th>
                      <th className="px-4 py-3 font-medium">Order</th>
                      <th className="px-4 py-3 font-medium tabular-nums">Used / Limit</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                    {entitlements.map((e) => (
                      <tr key={e.id}>
                        <td className="px-4 py-3 font-medium">{e.productTitle}</td>
                        <td className="px-4 py-3 font-mono text-xs">{e.orderId}</td>
                        <td className="px-4 py-3 tabular-nums text-xs">
                          {e.downloadsUsed}/{e.downloadLimit} {e.revoked ? '(Revoked)' : ''}
                        </td>
                        <td className="px-4 py-3 text-right space-x-3">
                          <button type="button" onClick={() => resetEntitlementDownloads(e.id)} className="text-xs font-semibold text-[#8C6D14] hover:underline dark:text-[#D4AF37]">
                            Reset
                          </button>
                          {!e.revoked && (
                            <button type="button" onClick={() => revokeEntitlement(e.id, 'Revoked by admin')} className="text-xs font-medium text-rose-600 hover:underline">
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
                <h3 className="text-sm font-semibold">Watermarked Download Logs ({downloadLogs.length})</h3>
                <ul className="mt-3 divide-y divide-[#0B132B]/8 text-xs dark:divide-white/10">
                  {downloadLogs.slice(0, 8).map((l) => (
                    <li key={l.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                      <span>{l.productTitle}</span>
                      <span className="font-mono text-[#64748B]">{l.watermarkRef} · TTL {l.tokenTtlMinutes}m</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* COUPONS */}
          {section === 'coupons' && (
            <div className="space-y-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!couponCode.trim()) return;
                  const val = Number(couponValue);
                  addCoupon({
                    code: couponCode.trim().toUpperCase(),
                    type: couponType,
                    value: couponType === 'fixed' ? val * 100 : val,
                    minOrderPaise: 9900,
                    maxUses: 200,
                    usedCount: 0,
                    perCustomerLimit: 1,
                    firstOrderOnly: false,
                    expiresAt: '2027-12-31',
                    active: true,
                    description: couponType === 'percentage' ? `${val}% off` : `Flat ₹${val} off`,
                  });
                  setCouponCode('');
                }}
                className="grid grid-cols-1 gap-3 sm:grid-cols-4"
              >
                <input
                  type="text"
                  placeholder="CODE (e.g. FEST20)"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  className="border border-[#0B132B]/20 bg-white px-3 py-2 text-sm font-mono dark:border-white/20 dark:bg-[#0E1833]"
                />
                <select
                  value={couponType}
                  onChange={(e) => setCouponType(e.target.value as 'percentage' | 'fixed')}
                  className="border border-[#0B132B]/20 bg-white px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0E1833]"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed Amount (₹)</option>
                </select>
                <input
                  type="number"
                  min={1}
                  value={couponValue}
                  onChange={(e) => setCouponValue(e.target.value)}
                  className="border border-[#0B132B]/20 bg-white px-3 py-2 text-sm tabular-nums dark:border-white/20 dark:bg-[#0E1833]"
                />
                <button type="submit" className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]">
                  Add Coupon
                </button>
              </form>
              <div className="divide-y divide-[#0B132B]/8 border border-[#0B132B]/10 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#0E1833]">
                {coupons.map((c) => (
                  <div key={c.code} className="flex items-center justify-between px-4 py-3.5 text-sm">
                    <div>
                      <p className="font-mono font-semibold">{c.code}</p>
                      <p className="text-xs text-[#64748B]">{c.description} · {c.usedCount}/{c.maxUses} used · Exp {c.expiresAt}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCoupon(c.code)}
                      className={`px-3 py-1 text-xs font-semibold ${
                        c.active
                          ? 'bg-emerald-50 text-[#059669] dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-[#64748B] dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {c.active ? 'Active' : 'Paused'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* AUTOMATION & FREE QUOTA MONITORING */}
          {section === 'automation' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {automations.map((job) => {
                  const pct = Math.min(100, Math.round((job.quotaUsed / Math.max(1, job.quotaLimit)) * 100));
                  return (
                    <div key={job.id} className="border border-[#0B132B]/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#0E1833]">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-medium text-[#8C6D14] dark:text-[#D4AF37]">{job.module} Automation</p>
                          <h3 className="text-sm font-semibold">{job.name}</h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleAutomation(job.id)}
                          className={`px-2.5 py-1 text-xs font-semibold ${
                            job.enabled
                              ? 'bg-[#059669] text-white'
                              : 'bg-slate-200 text-[#0B132B] dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {job.enabled ? 'Enabled' : 'Disabled'}
                        </button>
                      </div>
                      <p className="text-xs text-[#64748B] dark:text-[#B0BBD0]">{job.description}</p>
                      {/* Free-tier Quota Bar */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono text-[#64748B]">
                          <span>Free Quota Usage</span>
                          <span className="tabular-nums">{job.quotaUsed}/{job.quotaLimit} ({pct}%)</span>
                        </div>
                        <div className="h-1.5 w-full bg-[#0B132B]/10 dark:bg-white/10">
                          <div
                            className={`h-full ${pct > 80 ? 'bg-amber-600' : 'bg-[#D4AF37]'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] font-mono text-[#64748B]">Last: {job.lastRun}</span>
                        <button
                          type="button"
                          onClick={() => runAutomationNow(job.id)}
                          className="inline-flex items-center gap-1.5 border border-[#0B132B]/20 px-3 py-1.5 text-xs font-semibold hover:border-[#D4AF37] dark:border-white/20"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>Run Now</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* EMAIL SYSTEM */}
          {section === 'emails' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="lg:col-span-4 divide-y divide-[#0B132B]/8 border border-[#0B132B]/10 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#0E1833]">
                  {emailTemplates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTplId(t.id)}
                      className={`w-full px-4 py-3 text-left text-sm ${
                        selectedTplId === t.id ? 'bg-[#0B132B]/5 dark:bg-[#D4AF37]/10' : ''
                      }`}
                    >
                      <p className="font-semibold">{t.name}</p>
                      <p className="text-xs text-[#64748B]">{t.event}</p>
                    </button>
                  ))}
                </div>
                <div className="lg:col-span-8">
                  {(() => {
                    const tpl = emailTemplates.find((t) => t.id === selectedTplId);
                    if (!tpl) return null;
                    return (
                      <div className="border border-[#0B132B]/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#0E1833]">
                        <p className="text-sm font-semibold">Edit Template: {tpl.name}</p>
                        <input
                          type="text"
                          value={tpl.subject}
                          onChange={(e) => updateEmailTemplate(tpl.id, e.target.value, tpl.body, tpl.enabled)}
                          className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
                        />
                        <textarea
                          rows={5}
                          value={tpl.body}
                          onChange={(e) => updateEmailTemplate(tpl.id, tpl.subject, e.target.value, tpl.enabled)}
                          className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
                        />
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
                <h3 className="text-sm font-semibold">Email Queue Logs</h3>
                <ul className="mt-3 divide-y divide-[#0B132B]/8 text-xs dark:divide-white/10">
                  {emailLogs.map((l) => (
                    <li key={l.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                      <span>{l.subject} → {l.recipient}</span>
                      <span className="font-mono text-[#64748B]">{l.status} · retries: {l.retries}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* SUPPORT TICKETS */}
          {section === 'support' && (
            <div className="space-y-4">
              {tickets.map((t) => (
                <div key={t.id} className="border border-[#0B132B]/10 bg-white p-5 space-y-2 dark:border-white/10 dark:bg-[#0E1833]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{t.id} — {t.subject}</h3>
                    <div className="flex gap-3">
                      <button type="button" onClick={() => updateTicketStatus(t.id, 'resolved')} className="text-xs font-semibold text-[#059669]">Resolve</button>
                      <button type="button" onClick={() => updateTicketStatus(t.id, 'escalated')} className="text-xs font-semibold text-[#8C6D14] dark:text-[#D4AF37]">Escalate</button>
                    </div>
                  </div>
                  <p className="text-xs text-[#64748B]">{t.userEmail} · {t.category.replace('_', ' ')} · Status: {t.status}</p>
                  <p className="text-sm text-[#64748B] dark:text-[#B0BBD0]">{t.message}</p>
                </div>
              ))}
            </div>
          )}

          {/* DYNAMIC SUPER ADMIN & PHASE 1 MODULES */}
          {section === 'website-builder' && <AdminSiteBuilder />}
          {section === 'appearance' && <AdminAppearancePanel />}
          {section === 'marketing' && <AdminMarketingPanel />}
          {section === 'rbac' && <AdminRbacPanel />}
          {section === 'verifications' && (
            <AdminVerificationPanel onQueueChanged={setPendingVerificationsCount} />
          )}
          {section === 'question-bank' && (
            <AdminQuestionBankPanel onOpenMockTests={() => selectSection('mock-tests')} />
          )}
          {section === 'payments' && <AdminPaymentsPanel />}
          {section === 'profile' && <AdminProfilePanel />}

          {/* HONEST PHASE 2 PLACEHOLDER MODULES */}
          {section === 'pages' && (
            <AdminPhase2Placeholder
              moduleName="Pages Manager"
              description="Full CMS page creation, custom slugs, section composition, drafts, and version rollback for standalone storefront pages."
              plannedFeatures={[
                'Create, duplicate, publish, and unpublish custom landing pages',
                'Attach Website Builder sections directly to any page URL',
                'Revision history & one-click rollback',
                'Integrated SEO meta title, description, and canonical tags',
              ]}
              tableReady="The additive public.cms_pages table has been created in supabase/migrations/0007_phase1_foundation.sql with RLS enabled."
              relatedAction={{ label: 'Open Website Customizer', onClick: () => selectSection('website-builder') }}
            />
          )}
          {section === 'menus' && (
            <AdminPhase2Placeholder
              moduleName="Navigation Menus"
              description="Drag-and-drop management for header links, footer columns, mega menus, and mobile bottom navigation bars."
              plannedFeatures={[
                'Separate header, footer, and mobile bottom menu locations',
                'Nested dropdown support with safe internal/HTTPS URL validation',
                'Per-item visibility toggles and role-aware links',
                'Instant sync to live storefront header & footer',
              ]}
              tableReady="The additive public.navigation_menus table is ready in supabase/migrations/0007_phase1_foundation.sql."
              relatedAction={{ label: 'Open Website Customizer', onClick: () => selectSection('website-builder') }}
            />
          )}
          {section === 'media' && (
            <AdminPhase2Placeholder
              moduleName="Media Library"
              description="Centralized asset manager for product covers, banners, logos, and thumbnails stored in Cloudflare R2 with metadata & alt text."
              plannedFeatures={[
                'Upload, browse, search, and tag images & static assets',
                'Automatic WebP/size guidelines and alt-text enforcement',
                'Safe reference tracking before deleting assets in use',
                'Direct picker integration inside Website Customizer & Products',
              ]}
              tableReady="Reuses the existing public.media_library table alongside private paid-pdfs R2 storage."
              relatedAction={{ label: 'Manage PDF Files', onClick: () => selectSection('downloads') }}
            />
          )}
          {section === 'notifications' && (
            <AdminPhase2Placeholder
              moduleName="Notifications Centre"
              description="Unified broadcast inbox, order alerts, low-quota notices, and scheduled announcement dispatch across admin staff and learners."
              plannedFeatures={[
                'In-app admin alert bell with read/unread tracking',
                'Customer study updates and new edition announcements',
                'Webhook failure & verification queue instant alerts',
                'Channel preferences (in-app, email via Resend)',
              ]}
              tableReady="Reuses the existing public.notifications table created in earlier migrations."
              relatedAction={{ label: 'Open Email System', onClick: () => selectSection('emails') }}
            />
          )}

          {/* SEO MANAGER */}
          {section === 'seo' && <AdminSeoManager />}
          {section === 'mock-tests' && <AdminMockTestsPanel />}

          {/* INTEGRATIONS & SYSTEM HEALTH */}
          {section === 'integrations' && (
            <div className="space-y-6">
              <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-editorial text-xl font-semibold">System Health &amp; Integration Status</h2>
                  <span className="text-xs font-mono text-[#8C6D14] dark:text-[#D4AF37]">
                    {integrationStatus?.runtime || 'cloudflare-workers-ready'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Live boolean binding readiness only. Service-role keys and secrets remain strictly server-side.
                </p>

                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm">
                  {[
                    { name: 'Supabase PostgreSQL & Auth', ready: Boolean(integrationStatus?.supabaseConfigured) },
                    { name: 'Supabase Publishable Key', ready: Boolean(integrationStatus?.supabasePublishableSet) },
                    { name: `Razorpay (${integrationStatus?.razorpayMode || 'test'})`, ready: Boolean(integrationStatus?.razorpayConfigured) },
                    { name: 'Razorpay Webhook Secret', ready: Boolean(integrationStatus?.webhookSecretConfigured) },
                    { name: 'Cloudflare R2 PDF Bucket', ready: Boolean(integrationStatus?.r2Bound) },
                    { name: 'Cloudflare Turnstile', ready: Boolean(integrationStatus?.turnstileConfigured) },
                    { name: 'Resend Transactional Email', ready: Boolean(integrationStatus?.resendConfigured || integrationStatus?.emailConfigured) },
                    { name: 'Gemini AI API (Server)', ready: Boolean(integrationStatus?.geminiConfigured) },
                    { name: 'Cloudflare Cron Secret', ready: Boolean(integrationStatus?.cronProtected) },
                    { name: 'GA4 Measurement ID', ready: Boolean(integrationStatus?.ga4Configured) },
                    { name: 'GSC Verification Meta', ready: Boolean(integrationStatus?.gscConfigured) },
                    { name: 'Preview Firebase Firestore', ready: Boolean(integrationStatus?.firebaseConfigured) },
                  ].map((item) => (
                    <div key={item.name} className="flex items-center justify-between border border-[#0B132B]/10 px-4 py-3 dark:border-white/10">
                      <span className="text-xs font-medium">{item.name}</span>
                      <span className={`text-xs font-semibold ${item.ready ? 'text-[#16A34A] dark:text-emerald-400' : 'text-[#8A6208] dark:text-[#F9D978]'}`}>
                        {item.ready ? 'Ready' : 'Pending'}
                      </span>
                    </div>
                  ))}
                </div>

                {integrationStatus?.errors && integrationStatus.errors.length > 0 && (
                  <div className="mt-5 border border-[#D4AF37]/40 bg-[#D4AF37]/8 p-4">
                    <p className="text-xs font-semibold text-[#0B132B] dark:text-[#D4AF37]">
                      Pending Configuration Items Before Live Launch
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[#64748B] dark:text-[#E6DFCE]">
                      {integrationStatus.errors.map((err) => (
                        <li key={err}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="border border-[#0B132B]/10 bg-white p-6 space-y-3 dark:border-white/10 dark:bg-[#0E1833]">
                  <h2 className="font-editorial text-lg font-semibold">Razorpay Webhook &amp; Storage</h2>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Production Webhook URL (raw body HMAC-SHA256 verified):</p>
                  <p className="border border-[#0B132B]/10 bg-[#FAF9F6] px-3 py-2 font-mono text-xs dark:border-white/10 dark:bg-[#0B132B]">
                    https://shop.netoday.in/api/webhooks/razorpay
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Private Bucket: <span className="font-mono font-semibold text-[#0B132B] dark:text-[#D4AF37]">{integrationStatus?.privateBucket || 'paid-pdfs'}</span>
                  </p>
                </div>

                <div className="border border-[#0B132B]/10 bg-white p-6 space-y-3 dark:border-white/10 dark:bg-[#0E1833]">
                  <h2 className="font-editorial text-lg font-semibold">Cloudflare Cron Triggers</h2>
                  <ul className="space-y-1.5 text-xs font-mono text-[#64748B] dark:text-[#B0BBD0]">
                    {(integrationStatus?.cronSchedules || [
                      '0 18 * * * (Daily Report 23:30 IST)',
                      '*/30 * * * * (Reconcile & Email)',
                      '0 * * * * (Health)',
                    ]).map((cron) => (
                      <li key={cron} className="border border-[#0B132B]/8 bg-[#FAF9F6] px-3 py-1.5 dark:border-white/10 dark:bg-[#0B132B]">
                        {cron}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* SETTINGS */}
          {section === 'settings' && (
            <div className="border border-[#0B132B]/10 bg-white p-6 space-y-5 dark:border-white/10 dark:bg-[#0E1833]">
              <h2 className="font-editorial text-xl font-semibold">Storefront Customization &amp; Policies</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium">Top Announcement Banner</label>
                  <input
                    type="text"
                    value={settings.announcement}
                    onChange={(e) => updateSettings({ announcement: e.target.value })}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm dark:border-white/20 dark:bg-[#0B132B]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">Default Download Limit</label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={settings.defaultDownloadLimit}
                    onChange={(e) => updateSettings({ defaultDownloadLimit: Number(e.target.value) || 5 })}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">Signed Link TTL (5–10 minutes)</label>
                  <input
                    type="number"
                    min={5}
                    max={10}
                    value={settings.signedUrlTtlMinutes}
                    onChange={(e) => updateSettings({ signedUrlTtlMinutes: Math.min(10, Math.max(5, Number(e.target.value) || 8)) })}
                    className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
                  />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.gstEnabled}
                    onChange={(e) => updateSettings({ gstEnabled: e.target.checked, gstRatePercent: e.target.checked ? 18 : 0 })}
                    className="accent-[#0B132B] dark:accent-[#D4AF37]"
                  />
                  <span>Enable GST Calculation (only if GST registered)</span>
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.announcementVisible}
                    onChange={(e) => updateSettings({ announcementVisible: e.target.checked })}
                    className="accent-[#0B132B] dark:accent-[#D4AF37]"
                  />
                  <span>Show Announcement Bar</span>
                </label>
              </div>
            </div>
          )}

          {/* SECURITY & AUDIT LOGS */}
          {section === 'audit' && (
            <div className="space-y-6">
              <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
                <div className="border-b border-[#0B132B]/10 px-5 py-3.5 dark:border-white/10">
                  <h2 className="text-sm font-semibold">Server-Persisted Security &amp; Admin Activity Logs</h2>
                </div>
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b border-[#0B132B]/10 text-[#64748B] dark:border-white/10">
                    <tr>
                      <th className="px-4 py-3 font-medium">Timestamp</th>
                      <th className="px-4 py-3 font-medium">Actor</th>
                      <th className="px-4 py-3 font-medium">Event</th>
                      <th className="px-4 py-3 font-medium">Details</th>
                      <th className="px-4 py-3 font-medium">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                    {serverSecurityLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-[#64748B]">
                          No server-side security events recorded yet.
                        </td>
                      </tr>
                    ) : (
                      serverSecurityLogs.map((l) => (
                        <tr key={l.id}>
                          <td className="px-4 py-3 font-mono text-[#64748B]">{new Date(l.createdAt).toLocaleString()}</td>
                          <td className="px-4 py-3">{l.actorEmail} ({l.actorRole})</td>
                          <td className="px-4 py-3 font-mono font-semibold">{l.eventType}</td>
                          <td className="px-4 py-3 text-[#64748B] dark:text-[#B0BBD0]">{l.details}</td>
                          <td className="px-4 py-3">
                            <span className={l.success ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'font-semibold text-rose-600 dark:text-rose-400'}>
                              {l.success ? 'Allowed' : 'Blocked'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
                <div className="border-b border-[#0B132B]/10 px-5 py-3.5 dark:border-white/10">
                  <h2 className="text-sm font-semibold">Store Operations Audit Log</h2>
                </div>
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b border-[#0B132B]/10 text-[#64748B] dark:border-white/10">
                    <tr>
                      <th className="px-4 py-3 font-medium">Timestamp</th>
                      <th className="px-4 py-3 font-medium">Actor</th>
                      <th className="px-4 py-3 font-medium">Action</th>
                      <th className="px-4 py-3 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                    {auditLogs.map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-3 font-mono text-[#64748B]">{a.createdAt}</td>
                        <td className="px-4 py-3">{a.actorEmail} ({a.actorRole})</td>
                        <td className="px-4 py-3 font-semibold">{a.action}</td>
                        <td className="px-4 py-3 text-[#64748B] dark:text-[#B0BBD0]">{a.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      <AdminPdfSourceModal
        open={Boolean(pdfModalProduct)}
        productId={pdfModalProduct?.id || ''}
        productTitle={pdfModalProduct?.title || ''}
        currentPdf={pdfModalProduct ? pdfSources[pdfModalProduct.id] || null : null}
        firebaseUser={firebaseUser}
        onClose={() => setPdfModalProduct(null)}
        onSaved={(pdf) => {
          if (pdfModalProduct) handlePdfSourceSaved(pdfModalProduct.id, pdf);
        }}
        notify={notify}
      />
    </div>
  );
};
