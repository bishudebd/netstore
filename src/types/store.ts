export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'product_editor'
  | 'content_reviewer'
  | 'marketing_manager'
  | 'customer_support'
  | 'finance_manager'
  | 'customer';

export type ProductStatus =
  | 'draft'
  | 'under_review'
  | 'approved'
  | 'published'
  | 'archived';

export type PaymentStatus =
  | 'pending'
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'cancelled'
  | 'refunded'
  | 'partially_refunded'
  | 'disputed';

export type CategoryStatus = 'active' | 'disabled' | 'archived';

export type TicketCategory =
  | 'payment_issue'
  | 'download_issue'
  | 'product_error'
  | 'refund_request'
  | 'account_issue'
  | 'general_enquiry';

export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'escalated';

export type StoreMode = 'demo' | 'test' | 'live';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  order: number;
  status: CategoryStatus;
  parentId?: string;
}

export interface ProductSampleQuestion {
  q: string;
  options: string[];
  answerIndex: number;
  explanation: string;
  sourceNote: string;
}

export interface Product {
  id: string;
  title: string;
  slug: string;
  categoryId: string;
  subcategory?: string;
  shortDescription: string;
  fullDescription: string;
  /** Stored strictly in integer paise (₹1 = 100 paise) */
  regularPricePaise: number;
  discountedPricePaise: number;
  coverImage: string;
  coverTheme?: 'royal' | 'navy' | 'emerald' | 'bundle';
  fileFormat: string;
  fileSize: string;
  pages: number;
  language: string;
  author: string;
  version: string;
  lastUpdated: string;
  tags: string[];
  seoTitle: string;
  metaDescription: string;
  downloadLimit: number;
  accessDurationDays: number;
  featured: boolean;
  bestseller: boolean;
  isBundle: boolean;
  bundleProductIds?: string[];
  isFree: boolean;
  status: ProductStatus;
  tableOfContents: string[];
  samplePreviewNote: string;
  sampleQuestions?: ProductSampleQuestion[];
  /** Non-sensitive admin indicator only — private URLs/paths stay strictly server-side */
  pdfSourceType?: 'url' | 'upload';
  pdfFileName?: string;
  hasPdfAttached?: boolean;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface Coupon {
  code: string;
  type: 'percentage' | 'fixed';
  /** Percentage (e.g., 10 for 10%) or fixed paise */
  value: number;
  minOrderPaise: number;
  maxUses: number;
  usedCount: number;
  perCustomerLimit: number;
  firstOrderOnly: boolean;
  expiresAt: string;
  active: boolean;
  description: string;
}

export interface OrderItem {
  productId: string;
  title: string;
  pricePaise: number;
  fileFormat: string;
  version: string;
}

export interface Order {
  id: string;
  invoiceNumber: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone?: string;
  userState?: string;
  items: OrderItem[];
  couponCode?: string;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
  currency: 'INR';
  paymentStatus: PaymentStatus;
  paymentMethod: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  mode: StoreMode;
  createdAt: string;
  updatedAt: string;
  notes?: string;
}

export interface Entitlement {
  id: string;
  userId: string;
  orderId: string;
  productId: string;
  productTitle: string;
  version: string;
  fileFormat: string;
  fileSize: string;
  downloadsUsed: number;
  downloadLimit: number;
  expiresAt: string;
  revoked: boolean;
  revokeReason?: string;
  createdAt: string;
}

export interface DownloadLog {
  id: string;
  userId: string;
  userEmail: string;
  orderId: string;
  productId: string;
  productTitle: string;
  watermarkRef: string;
  downloadedAt: string;
  tokenTtlMinutes: number;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userEmail: string;
  orderId?: string;
  category: TicketCategory;
  subject: string;
  message: string;
  status: TicketStatus;
  response?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailTemplate {
  id: string;
  event: string;
  name: string;
  subject: string;
  body: string;
  enabled: boolean;
  lastUpdated: string;
}

export interface EmailLog {
  id: string;
  event: string;
  recipient: string;
  subject: string;
  status: 'queued' | 'simulated' | 'sent' | 'failed';
  retries: number;
  createdAt: string;
}

export interface AutomationJob {
  id: string;
  module: 'Order' | 'Product' | 'Marketing' | 'Customer' | 'Revenue' | 'System';
  name: string;
  description: string;
  trigger: string;
  enabled: boolean;
  lastRun: string;
  nextRun?: string;
  status: 'idle' | 'completed' | 'paused_quota' | 'error';
  retryCount: number;
  quotaUsed: number;
  quotaLimit: number;
}

export interface BlogArticle {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  content: string;
  publishedAt: string;
  readTime: string;
  relatedCategoryId: string;
}

export interface AuditLog {
  id: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface WebsiteSettings {
  storeName: string;
  tagline: string;
  parentCompany: string;
  mainWebsiteUrl: string;
  storeDomain: string;
  announcement: string;
  announcementVisible: boolean;
  supportEmail: string;
  supportPhone: string;
  address: string;
  gstEnabled: boolean;
  gstRatePercent: number;
  gstNumber: string;
  maintenanceMode: boolean;
  ga4MeasurementId: string;
  gscVerification: string;
  defaultDownloadLimit: number;
  signedUrlTtlMinutes: number;
}

export interface ReviewQueueItem {
  id: string;
  productTitle: string;
  contentType: string;
  generatedAt: string;
  duplicateWarnings: number;
  status: 'under_review' | 'approved' | 'changes_requested';
  sourceNote: string;
  previewText: string;
}

export type MockTestDifficulty = 'easy' | 'medium' | 'hard';

export interface MockTestQuestion {
  id: string;
  question: string;
  options: [string, string, string, string];
  answerIndex: number;
  explanation: string;
  subject: string;
  difficulty: MockTestDifficulty;
}

export interface MockTest {
  id: string;
  slug: string;
  title: string;
  examCategory: string;
  description: string;
  durationMinutes: number;
  marksPerQuestion: number;
  negativeMarks: number;
  difficulty: MockTestDifficulty;
  language: string;
  isFree: boolean;
  published: boolean;
  questions: MockTestQuestion[];
  updatedAt: string;
}

export interface MockTestAttempt {
  id: string;
  testId: string;
  testSlug: string;
  testTitle: string;
  examCategory: string;
  mode: 'exam' | 'practice';
  answers: Record<string, number>;
  markedForReview: string[];
  score: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  accuracyPercent: number;
  timeSpentSeconds: number;
  submittedAt: string;
}

export type AppRoute =
  | { page: 'home' }
  | { page: 'products'; categorySlug?: string; filter?: 'featured' | 'bestsellers' | 'bundles' | 'free' | 'latest' }
  | { page: 'categories' }
  | { page: 'product'; slug: string }
  | { page: 'search'; query: string }
  | { page: 'cart' }
  | { page: 'checkout' }
  | { page: 'payment-status'; orderId?: string }
  | { page: 'login' }
  | { page: 'register' }
  | { page: 'forgot-password' }
  | { page: 'dashboard'; tab?: 'overview' | 'exams' | 'orders' | 'downloads' | 'memberships' | 'notifications' | 'wishlist' | 'profile' | 'support' }
  | { page: 'verify-order' }
  | { page: 'help' }
  | { page: 'contact' }
  | { page: 'about' }
  | { page: 'blog'; slug?: string }
  | { page: 'mock-tests' }
  | { page: 'mock-test'; slug: string }
  | { page: 'policy'; type: 'privacy' | 'terms' | 'refund' | 'delivery' | 'copyright' | 'cookie' | 'grievance' }
  | { page: 'cms-page'; slug: string }
  | { page: 'admin'; section?: string }
  | { page: 'not-found'; path?: string };
