export interface ServerProductPricing {
  id: string;
  slug: string;
  title: string;
  category: string;
  regularPricePaise: number;
  discountedPricePaise: number;
  isFree: boolean;
  isBundle: boolean;
  fileFormat: string;
  pages: number;
  language: string;
  version: string;
  tableOfContents: string[];
  samplePreviewNote: string;
}

export interface ServerCoupon {
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  minOrderPaise: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  active: boolean;
}

export const SERVER_CATALOG: ServerProductPricing[] = [
  {
    id: 'prod-tripura-gk-500',
    slug: 'tripura-gk-500-mcqs',
    title: 'Tripura GK 500 MCQs',
    category: 'Tripura General Knowledge',
    regularPricePaise: 14900,
    discountedPricePaise: 9900,
    isFree: false,
    isBundle: false,
    fileFormat: 'PDF (A4 Print-Ready)',
    pages: 112,
    language: 'English (Unicode Ready)',
    version: '1.0-demo',
    tableOfContents: [
      '01. Outline of Tripura Geography & Physical Divisions',
      '02. Historical Chronology & Heritage Landmarks',
      '03. State Administration & Constitutional Framework',
      '04. Economy, Agriculture, and Regional Connectivity',
      '05. Language, Festivals & Cultural Diversity',
      '06. Practice Set Index & Editorial Verification Sheet',
    ],
    samplePreviewNote:
      'Demo Mode preview edition containing syllabus structure and sample format illustrations. Final verified MCQs are approved by editors before live publication.',
  },
  {
    id: 'prod-ldc-udc-guide',
    slug: 'tripura-ldc-udc-exam-guide',
    title: 'Tripura LDC & UDC Exam Guide',
    category: 'LDC and UDC',
    regularPricePaise: 29900,
    discountedPricePaise: 19900,
    isFree: false,
    isBundle: false,
    fileFormat: 'PDF (A4 Digital + Print)',
    pages: 218,
    language: 'English',
    version: '1.0-demo',
    tableOfContents: [
      '01. Exam Pattern & Syllabus Breakdown',
      '02. English Grammar & Comprehension Framework',
      '03. Tripura & Northeast India GK Roadmap',
      '04. Basic Arithmetic & Office Calculations',
      '05. Typing & Computer Proficiency Overview',
      '06. 8-Week Revision Timetable',
    ],
    samplePreviewNote:
      'Demo Mode preview edition containing syllabus structure and revision framework templates.',
  },
  {
    id: 'prod-jrbt-group-d',
    slug: 'jrbt-group-d-preparation-guide',
    title: 'JRBT Group D Preparation Guide',
    category: 'JRBT Group D',
    regularPricePaise: 22900,
    discountedPricePaise: 14900,
    isFree: false,
    isBundle: false,
    fileFormat: 'PDF (Mobile-Optimized A4)',
    pages: 148,
    language: 'English',
    version: '1.0-demo',
    tableOfContents: [
      '01. JRBT Group D Recruitment Overview',
      '02. Foundational General Knowledge Checklist',
      '03. Elementary Mathematics Practice Sheet',
      '04. Everyday English Usage & Vocabulary',
      '05. Personal Interview Preparation Notes',
    ],
    samplePreviewNote:
      'Demo Mode sample guide clearly marked as placeholder content for platform evaluation.',
  },
  {
    id: 'prod-banking-exam-guide',
    slug: 'ibps-sbi-banking-exam-guide',
    title: 'IBPS & SBI Banking Exam Guide',
    category: 'Banking Exams',
    regularPricePaise: 44900,
    discountedPricePaise: 29900,
    isFree: false,
    isBundle: false,
    fileFormat: 'PDF + Formula Sheet',
    pages: 296,
    language: 'English',
    version: '1.0-demo',
    tableOfContents: [
      '01. Prelims vs Mains Strategy Blueprint',
      '02. Quantitative Aptitude Formula Compendium',
      '03. Seating Arrangement & Puzzle Framework',
      '04. Reading Comprehension & Error Spotting',
      '05. Banking Awareness & Financial Terms Glossary',
      '06. Mock Test Score Tracking Ledger',
    ],
    samplePreviewNote:
      'Demo Mode sample PDF outline for testing checkout and personalized watermarked delivery.',
  },
  {
    id: 'prod-resume-bundle',
    slug: 'professional-resume-template-bundle',
    title: 'Professional Resume Template Bundle',
    category: 'Resume Templates',
    regularPricePaise: 19900,
    discountedPricePaise: 9900,
    isFree: false,
    isBundle: false,
    fileFormat: 'PDF + Editable Layout Guide',
    pages: 34,
    language: 'English',
    version: '1.0-demo',
    tableOfContents: [
      '01. Fresher Single-Column ATS Layout',
      '02. Experienced Specialist Two-Section Layout',
      '03. Academic & Teaching CV Blueprint',
      '04. Cover Letter Writing Checklist',
      '05. Action Verb & Bullet Quantifier Sheet',
    ],
    samplePreviewNote:
      'Demo Mode sample template pack generated safely by the built-in PDF engine.',
  },
  {
    id: 'prod-tripura-mega-bundle',
    slug: 'tripura-competitive-exam-mega-bundle',
    title: 'Tripura Competitive Exam Mega Bundle',
    category: 'Tripura Government Exams',
    regularPricePaise: 89600,
    discountedPricePaise: 49900,
    isFree: false,
    isBundle: true,
    fileFormat: '4 PDF Editions (Bundled)',
    pages: 512,
    language: 'English',
    version: '1.0-demo',
    tableOfContents: [
      'Pack 01. Tripura GK 500 MCQs (112 pages)',
      'Pack 02. Tripura LDC & UDC Exam Guide (218 pages)',
      'Pack 03. JRBT Group D Preparation Guide (148 pages)',
      'Pack 04. Professional Resume Template Bundle (34 pages)',
    ],
    samplePreviewNote:
      'Demo Mode bundle demonstration — unlocks instant access to all bundled sample editions.',
  },
  {
    id: 'prod-free-syllabus-tracker',
    slug: 'free-exam-syllabus-revision-planner',
    title: '2027 Competitive Exam Syllabus & Revision Planner',
    category: 'Free Resources',
    regularPricePaise: 0,
    discountedPricePaise: 0,
    isFree: true,
    isBundle: false,
    fileFormat: 'PDF (A4 Printable)',
    pages: 24,
    language: 'English',
    version: '1.0',
    tableOfContents: [
      '01. 12-Week Study Calendar Grid',
      '02. Subject Mastery Tracker',
      '03. Mock Test Error Log',
      '04. Daily Revision Checklist',
    ],
    samplePreviewNote:
      'Complimentary study planner issued via zero-value automated checkout.',
  },
];

export const SERVER_COUPONS: ServerCoupon[] = [
  {
    code: 'WELCOME10',
    type: 'percentage',
    value: 10,
    minOrderPaise: 9900,
    maxUses: 500,
    usedCount: 42,
    expiresAt: '2027-12-31',
    active: true,
  },
  {
    code: 'TRIPURA50',
    type: 'fixed',
    value: 5000,
    minOrderPaise: 19900,
    maxUses: 200,
    usedCount: 19,
    expiresAt: '2027-06-30',
    active: true,
  },
  {
    code: 'BUNDLE15',
    type: 'percentage',
    value: 15,
    minOrderPaise: 40000,
    maxUses: 100,
    usedCount: 8,
    expiresAt: '2027-12-31',
    active: true,
  },
];

export interface ComputedOrderTotals {
  items: { productId: string; title: string; pricePaise: number; fileFormat: string; version: string }[];
  subtotalPaise: number;
  discountPaise: number;
  appliedCoupon?: string;
  taxPaise: number;
  totalPaise: number;
  error?: string;
}

export function calculateServerTotals(
  productIds: string[],
  couponCode?: string,
  gstEnabled = false,
  gstRatePercent = 0
): ComputedOrderTotals {
  const uniqueIds = Array.from(new Set(productIds));
  const items: ComputedOrderTotals['items'] = [];
  let subtotalPaise = 0;

  for (const id of uniqueIds) {
    const product = SERVER_CATALOG.find((p) => p.id === id);
    if (!product) {
      return {
        items: [],
        subtotalPaise: 0,
        discountPaise: 0,
        taxPaise: 0,
        totalPaise: 0,
        error: `Product not found in catalogue: ${id}`,
      };
    }
    const unitPrice = product.isFree ? 0 : Math.min(product.regularPricePaise, product.discountedPricePaise);
    subtotalPaise += unitPrice;
    items.push({
      productId: product.id,
      title: product.title,
      pricePaise: unitPrice,
      fileFormat: product.fileFormat,
      version: product.version,
    });
  }

  let discountPaise = 0;
  let appliedCoupon: string | undefined;

  if (couponCode && couponCode.trim().length > 0 && subtotalPaise > 0) {
    const normalized = couponCode.trim().toUpperCase();
    const coupon = SERVER_COUPONS.find((c) => c.code === normalized);
    if (!coupon || !coupon.active) {
      return {
        items,
        subtotalPaise,
        discountPaise: 0,
        taxPaise: 0,
        totalPaise: subtotalPaise,
        error: 'Coupon code is invalid or inactive.',
      };
    }
    const today = new Date().toISOString().slice(0, 10);
    if (coupon.expiresAt < today) {
      return {
        items,
        subtotalPaise,
        discountPaise: 0,
        taxPaise: 0,
        totalPaise: subtotalPaise,
        error: 'Coupon code has expired.',
      };
    }
    if (coupon.usedCount >= coupon.maxUses) {
      return {
        items,
        subtotalPaise,
        discountPaise: 0,
        taxPaise: 0,
        totalPaise: subtotalPaise,
        error: 'Coupon redemption limit reached.',
      };
    }
    if (subtotalPaise < coupon.minOrderPaise) {
      return {
        items,
        subtotalPaise,
        discountPaise: 0,
        taxPaise: 0,
        totalPaise: subtotalPaise,
        error: `Minimum order value for ${coupon.code} is Rs. ${(coupon.minOrderPaise / 100).toFixed(0)}.`,
      };
    }

    appliedCoupon = coupon.code;
    if (coupon.type === 'percentage') {
      discountPaise = Math.round((subtotalPaise * coupon.value) / 100);
    } else {
      discountPaise = Math.min(coupon.value, subtotalPaise);
    }
  }

  const taxablePaise = Math.max(0, subtotalPaise - discountPaise);
  const taxPaise = gstEnabled && gstRatePercent > 0 ? Math.round((taxablePaise * gstRatePercent) / 100) : 0;
  const totalPaise = taxablePaise + taxPaise;

  return {
    items,
    subtotalPaise,
    discountPaise,
    appliedCoupon,
    taxPaise,
    totalPaise,
  };
}
