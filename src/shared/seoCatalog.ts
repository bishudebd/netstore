export interface SeoCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  order: number;
  status: 'active' | 'disabled' | 'archived';
}

export interface SeoProduct {
  id: string;
  title: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  shortDescription: string;
  fullDescription: string;
  regularPricePaise: number;
  discountedPricePaise: number;
  coverImage: string;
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
  featured: boolean;
  bestseller: boolean;
  isBundle: boolean;
  isFree: boolean;
  status: 'draft' | 'under_review' | 'approved' | 'published' | 'archived';
  tableOfContents: string[];
  samplePreviewNote: string;
  sampleQuestions?: {
    q: string;
    options: string[];
    answerIndex: number;
    explanation: string;
    sourceNote: string;
  }[];
}

export interface SeoBlogArticle {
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

export interface SeoPolicy {
  slug: string;
  type: 'privacy' | 'terms' | 'refund' | 'delivery' | 'copyright' | 'cookie' | 'grievance';
  title: string;
  metaDescription: string;
  updated: string;
  sections: { heading: string; body: string }[];
}

export const SEO_STORE = {
  name: 'NEToday Digital Store',
  tagline: 'Your Success. Our Commitment.',
  parentCompany: 'BorokFy Technologies',
  mainWebsiteUrl: 'https://netoday.in',
  defaultDomain: 'https://store.netoday.in',
  supportEmail: 'support@netoday.in',
  address: 'Agartala, Tripura, India — 799001',
  defaultOgImage: '/src/assets/images/luxury_hero_ebooks.webp',
};

export const SEO_CATEGORIES: SeoCategory[] = [
  { id: 'cat-tripura-gov', name: 'Tripura Government Exams', slug: 'tripura-government-exams', description: 'Syllabus-aligned guides and practice manuals for state recruitment exams.', order: 1, status: 'active' },
  { id: 'cat-tpsc', name: 'TPSC', slug: 'tpsc', description: 'Tripura Public Service Commission preliminary and mains study packs.', order: 2, status: 'active' },
  { id: 'cat-jrbt-c', name: 'JRBT Group C', slug: 'jrbt-group-c', description: 'Structured notes and test practice for Joint Recruitment Board Group C.', order: 3, status: 'active' },
  { id: 'cat-jrbt-d', name: 'JRBT Group D', slug: 'jrbt-group-d', description: 'Concise exam preparation guides tailored for Group D aspirants.', order: 4, status: 'active' },
  { id: 'cat-ldc-udc', name: 'LDC and UDC', slug: 'ldc-and-udc', description: 'Complete clerical exam modules covering English, GK, and Aptitude.', order: 5, status: 'active' },
  { id: 'cat-banking', name: 'Banking Exams', slug: 'banking-exams', description: 'IBPS, SBI, and RRB Officer & Clerk preparation ebooks.', order: 6, status: 'active' },
  { id: 'cat-ssc', name: 'SSC Exams', slug: 'ssc-exams', description: 'SSC CGL, CHSL, and MTS revision guides and question sets.', order: 7, status: 'active' },
  { id: 'cat-railway', name: 'Railway Exams', slug: 'railway-exams', description: 'RRB NTPC and Group D study notes and speed tests.', order: 8, status: 'active' },
  { id: 'cat-teaching', name: 'Teaching Exams', slug: 'teaching-exams', description: 'TET, CTET, and TRBT pedagogy and subject guides.', order: 9, status: 'active' },
  { id: 'cat-tripura-gk', name: 'Tripura General Knowledge', slug: 'tripura-general-knowledge', description: 'History, geography, culture, polity, and economy of Tripura.', order: 10, status: 'active' },
  { id: 'cat-current-affairs', name: 'Current Affairs', slug: 'current-affairs', description: 'Monthly digests focusing on Northeast India and national events.', order: 11, status: 'active' },
  { id: 'cat-reasoning', name: 'Reasoning', slug: 'reasoning', description: 'Logical, verbal, and analytical reasoning practice sets.', order: 12, status: 'active' },
  { id: 'cat-quant', name: 'Quantitative Aptitude', slug: 'quantitative-aptitude', description: 'Formula sheets, worked examples, and arithmetic drills.', order: 13, status: 'active' },
  { id: 'cat-english', name: 'English Language', slug: 'english-language', description: 'Grammar rules, comprehension strategies, and vocabulary builders.', order: 14, status: 'active' },
  { id: 'cat-computer', name: 'Computer Knowledge', slug: 'computer-knowledge', description: 'Office productivity, networking, and computer fundamentals.', order: 15, status: 'active' },
  { id: 'cat-resume', name: 'Resume Templates', slug: 'resume-templates', description: 'ATS-friendly editable CV and cover letter templates.', order: 16, status: 'active' },
  { id: 'cat-interview', name: 'Interview Preparation', slug: 'interview-preparation', description: 'HR & panel interview frameworks for government and private roles.', order: 17, status: 'active' },
  { id: 'cat-web-templates', name: 'Website Templates', slug: 'website-templates', description: 'Clean responsive starter templates for portfolios and businesses.', order: 18, status: 'active' },
  { id: 'cat-free', name: 'Free Resources', slug: 'free-resources', description: 'Complimentary syllabus checklists, calendars, and sample guides.', order: 19, status: 'active' },
  { id: 'cat-mock-test', name: 'Mock Test', slug: 'mock-test', description: 'Printable OMR-ready mock test booklets with answer keys.', order: 20, status: 'active' },
];

export const SEO_PRODUCTS: SeoProduct[] = [
  {
    id: 'prod-tripura-gk-500',
    title: 'Tripura GK 500 MCQs',
    slug: 'tripura-gk-500-mcqs',
    categoryId: 'cat-tripura-gk',
    categoryName: 'Tripura General Knowledge',
    categorySlug: 'tripura-general-knowledge',
    shortDescription: 'Structured sample edition covering Tripura history, geography, polity, economy, and culture with chapter notes.',
    fullDescription:
      'Designed for TPSC, JRBT, TRBT, and Tripura Police aspirants. This demonstration catalogue listing illustrates how verified question banks are organized with topic indices, answer keys, explanatory notes, and edition versioning. Sample PDF downloads include clearly labeled preview content ready for editorial verification before live sale.',
    regularPricePaise: 14900,
    discountedPricePaise: 9900,
    coverImage: '/src/assets/images/cover_tripura_gk_gold.webp',
    fileFormat: 'PDF (A4 Print-Ready)',
    fileSize: '4.2 MB',
    pages: 112,
    language: 'English (Unicode Ready)',
    author: 'NEToday Editorial Team',
    version: '1.0-demo',
    lastUpdated: '2026-12-01',
    tags: ['Tripura GK', 'MCQ', 'TPSC', 'JRBT'],
    seoTitle: 'Tripura GK 500 MCQs PDF – NEToday Digital Store',
    metaDescription: 'Structured Tripura General Knowledge 500 MCQs PDF sample covering history, geography, polity, and culture for TPSC and JRBT exam preparation.',
    featured: true,
    bestseller: true,
    isBundle: false,
    isFree: false,
    status: 'published',
    tableOfContents: [
      '01. Outline of Tripura Geography & Physical Divisions',
      '02. Historical Chronology & Heritage Landmarks',
      '03. State Administration & Constitutional Framework',
      '04. Economy, Agriculture, and Regional Connectivity',
      '05. Language, Festivals & Cultural Diversity',
      '06. Practice Set Index & Editorial Verification Sheet',
    ],
    samplePreviewNote: 'Demo Mode preview file — contains clearly marked structure & syllabus outline only. No unverified exam answers are sold as final content.',
    sampleQuestions: [
      {
        q: '[Demo Format Sample] Which city serves as the state capital of Tripura?',
        options: ['Dharmanagar', 'Agartala', 'Udaipur', 'Kailashahar'],
        answerIndex: 1,
        explanation: 'Agartala is the capital and largest city of Tripura, located in West Tripura district.',
        sourceNote: 'Official State Portal (Demo Format Illustration)',
      },
      {
        q: '[Demo Format Sample] How does NEToday structure verified MCQ explanations?',
        options: ['Answer key only', 'Question with source reference & concise note', 'Unreviewed draft', 'Image screenshot'],
        answerIndex: 1,
        explanation: 'Every published edition includes structured source references reviewed by the editorial team prior to release.',
        sourceNote: 'NEToday Editorial Policy',
      },
    ],
  },
  {
    id: 'prod-ldc-udc-guide',
    title: 'Tripura LDC & UDC Exam Guide',
    slug: 'tripura-ldc-udc-exam-guide',
    categoryId: 'cat-ldc-udc',
    categoryName: 'LDC and UDC',
    categorySlug: 'ldc-and-udc',
    shortDescription: 'Comprehensive preparation blueprint for LDC & UDC clerical examinations with English, GK, and study planner.',
    fullDescription:
      'A structured syllabus walkthrough built for Lower Division Clerk and Upper Division Clerk applicants across Tripura. Covers exam pattern framing, General English modules, Tripura GK topic mapping, and weekly revision schedules. Clearly labeled as a demonstration sample during preview mode.',
    regularPricePaise: 29900,
    discountedPricePaise: 19900,
    coverImage: '/src/assets/images/cover_ldc_udc_gold.webp',
    fileFormat: 'PDF (A4 Digital + Print)',
    fileSize: '8.6 MB',
    pages: 218,
    language: 'English',
    author: 'NEToday Editorial Team',
    version: '1.0-demo',
    lastUpdated: '2026-12-05',
    tags: ['LDC', 'UDC', 'JRBT', 'Clerk Exam'],
    seoTitle: 'Tripura LDC & UDC Exam Guide PDF – NEToday Digital Store',
    metaDescription: 'Download the Tripura LDC & UDC Exam Guide PDF sample with syllabus breakdown, English grammar, Tripura GK roadmap, and 8-week timetable.',
    featured: true,
    bestseller: true,
    isBundle: false,
    isFree: false,
    status: 'published',
    tableOfContents: [
      '01. Exam Pattern & Syllabus Breakdown',
      '02. English Grammar & Comprehension Framework',
      '03. Tripura & Northeast India GK Roadmap',
      '04. Basic Arithmetic & Office Calculations',
      '05. Typing & Computer Proficiency Overview',
      '06. 8-Week Revision Timetable',
    ],
    samplePreviewNote: 'Demo Mode preview edition containing syllabus structure and revision framework templates.',
  },
  {
    id: 'prod-jrbt-group-d',
    title: 'JRBT Group D Preparation Guide',
    slug: 'jrbt-group-d-preparation-guide',
    categoryId: 'cat-jrbt-d',
    categoryName: 'JRBT Group D',
    categorySlug: 'jrbt-group-d',
    shortDescription: 'Concise, easy-to-read revision manual tailored for JRBT Group D written test and interview preparation.',
    fullDescription:
      'Designed for low-bandwidth download and effortless mobile reading on Android devices. Organizes core General Knowledge, elementary mathematics, English comprehension, and interview readiness into digestible chapters. Demonstration sample listing.',
    regularPricePaise: 22900,
    discountedPricePaise: 14900,
    coverImage: '/src/assets/images/cover_jrbt_gold.webp',
    fileFormat: 'PDF (Mobile-Optimized A4)',
    fileSize: '5.1 MB',
    pages: 148,
    language: 'English (Bengali & Kokborok ready)',
    author: 'NEToday Editorial Team',
    version: '1.0-demo',
    lastUpdated: '2026-12-08',
    tags: ['JRBT Group D', 'Tripura Jobs', 'Study Guide'],
    seoTitle: 'JRBT Group D Preparation Guide PDF – NEToday Digital Store',
    metaDescription: 'Affordable mobile-friendly JRBT Group D preparation guide PDF sample covering GK, elementary maths, English usage, and interview notes.',
    featured: true,
    bestseller: false,
    isBundle: false,
    isFree: false,
    status: 'published',
    tableOfContents: [
      '01. JRBT Group D Recruitment Overview',
      '02. Foundational General Knowledge Checklist',
      '03. Elementary Mathematics Practice Sheet',
      '04. Everyday English Usage & Vocabulary',
      '05. Personal Interview Preparation Notes',
    ],
    samplePreviewNote: 'Demo Mode sample guide clearly marked as placeholder content for platform evaluation.',
  },
  {
    id: 'prod-banking-exam-guide',
    title: 'IBPS & SBI Banking Exam Guide',
    slug: 'ibps-sbi-banking-exam-guide',
    categoryId: 'cat-banking',
    categoryName: 'Banking Exams',
    categorySlug: 'banking-exams',
    shortDescription: 'Quantitative aptitude, reasoning puzzles, English language, and banking awareness preparation roadmap.',
    fullDescription:
      'Built for national banking exam candidates targeting IBPS PO/Clerk, SBI PO/Clerk, and Regional Rural Banks across India and the Northeast. Focuses on structured study sprints, formula sheets, and mock-analysis templates.',
    regularPricePaise: 44900,
    discountedPricePaise: 29900,
    coverImage: '/src/assets/images/cover_banking_gold.webp',
    fileFormat: 'PDF + Formula Sheet',
    fileSize: '11.4 MB',
    pages: 296,
    language: 'English',
    author: 'NEToday Career Press',
    version: '1.0-demo',
    lastUpdated: '2026-12-10',
    tags: ['IBPS', 'SBI', 'Banking', 'Quant', 'Reasoning'],
    seoTitle: 'IBPS & SBI Banking Exam Guide PDF – NEToday Digital Store',
    metaDescription: 'Prepare for IBPS PO, Clerk, and SBI exams with quantitative aptitude formulas, reasoning puzzle frameworks, and banking awareness notes.',
    featured: true,
    bestseller: true,
    isBundle: false,
    isFree: false,
    status: 'published',
    tableOfContents: [
      '01. Prelims vs Mains Strategy Blueprint',
      '02. Quantitative Aptitude Formula Compendium',
      '03. Seating Arrangement & Puzzle Framework',
      '04. Reading Comprehension & Error Spotting',
      '05. Banking Awareness & Financial Terms Glossary',
      '06. Mock Test Score Tracking Ledger',
    ],
    samplePreviewNote: 'Demo Mode sample PDF outline for testing checkout and personalized watermarked delivery.',
  },
  {
    id: 'prod-resume-bundle',
    title: 'Professional Resume Template Bundle',
    slug: 'professional-resume-template-bundle',
    categoryId: 'cat-resume',
    categoryName: 'Resume Templates',
    categorySlug: 'resume-templates',
    shortDescription: 'Clean ATS-friendly resume layouts, cover letter guides, and interview checklists for freshers and professionals.',
    fullDescription:
      'A curated set of crisp, readable resume layouts built with balanced spacing and zero clutter. Suitable for private-sector job applications, internships, teaching positions, and corporate roles across India.',
    regularPricePaise: 19900,
    discountedPricePaise: 9900,
    coverImage: '/src/assets/images/cover_resume_gold.webp',
    fileFormat: 'PDF + Editable Layout Guide',
    fileSize: '3.4 MB',
    pages: 34,
    language: 'English',
    author: 'BorokFy Design Studio',
    version: '1.0-demo',
    lastUpdated: '2026-12-12',
    tags: ['Resume', 'CV', 'ATS Friendly', 'Freshers'],
    seoTitle: 'Professional Resume Template Bundle – NEToday Digital Store',
    metaDescription: 'Get ATS-friendly fresher and experienced resume templates, cover letter checklists, and action verb sheets for Indian job applications.',
    featured: false,
    bestseller: true,
    isBundle: false,
    isFree: false,
    status: 'published',
    tableOfContents: [
      '01. Fresher Single-Column ATS Layout',
      '02. Experienced Specialist Two-Section Layout',
      '03. Academic & Teaching CV Blueprint',
      '04. Cover Letter Writing Checklist',
      '05. Action Verb & Bullet Quantifier Sheet',
    ],
    samplePreviewNote: 'Demo Mode sample template pack generated safely by the built-in PDF engine.',
  },
  {
    id: 'prod-tripura-mega-bundle',
    title: 'Tripura Competitive Exam Mega Bundle',
    slug: 'tripura-competitive-exam-mega-bundle',
    categoryId: 'cat-tripura-gov',
    categoryName: 'Tripura Government Exams',
    categorySlug: 'tripura-government-exams',
    shortDescription: 'Value bundle combining Tripura GK 500 MCQs, LDC & UDC Guide, JRBT Group D Guide, and Resume Bundle.',
    fullDescription:
      'Complete exam preparation starter bundle created by NEToday Digital Store. Saves significantly compared to buying individual editions separately, with centralized access to future verified edition updates inside your customer dashboard.',
    regularPricePaise: 89600,
    discountedPricePaise: 49900,
    coverImage: '/src/assets/images/luxury_hero_ebooks.webp',
    fileFormat: '4 PDF Editions (Bundled)',
    fileSize: '21.3 MB',
    pages: 512,
    language: 'English',
    author: 'NEToday Editorial Team',
    version: '1.0-demo',
    lastUpdated: '2026-12-14',
    tags: ['Mega Bundle', 'Tripura GK', 'LDC UDC', 'JRBT'],
    seoTitle: 'Tripura Competitive Exam Mega Bundle – NEToday Digital Store',
    metaDescription: 'Save on four essential Tripura exam and career study packs: GK 500 MCQs, LDC & UDC Guide, JRBT Group D Guide, and Resume Bundle.',
    featured: true,
    bestseller: true,
    isBundle: true,
    isFree: false,
    status: 'published',
    tableOfContents: [
      'Pack 01. Tripura GK 500 MCQs (112 pages)',
      'Pack 02. Tripura LDC & UDC Exam Guide (218 pages)',
      'Pack 03. JRBT Group D Preparation Guide (148 pages)',
      'Pack 04. Professional Resume Template Bundle (34 pages)',
    ],
    samplePreviewNote: 'Demo Mode bundle demonstration — unlocks instant access to all bundled sample editions.',
  },
  {
    id: 'prod-free-syllabus-tracker',
    title: '2027 Competitive Exam Syllabus & Revision Planner',
    slug: 'free-exam-syllabus-revision-planner',
    categoryId: 'cat-free',
    categoryName: 'Free Resources',
    categorySlug: 'free-resources',
    shortDescription: 'Complimentary printable weekly study schedule, topic tracker, and mock test score sheet.',
    fullDescription:
      'Start organizing your exam preparation immediately with this free zero-value download. Demonstrates our automated free checkout flow that issues an entitlement without invoking Razorpay.',
    regularPricePaise: 0,
    discountedPricePaise: 0,
    coverImage: '/src/assets/images/luxury_hero_ebooks.webp',
    fileFormat: 'PDF (A4 Printable)',
    fileSize: '1.4 MB',
    pages: 24,
    language: 'English',
    author: 'NEToday Editorial Team',
    version: '1.0',
    lastUpdated: '2026-12-15',
    tags: ['Free', 'Study Planner', 'Checklist'],
    seoTitle: 'Free Exam Syllabus & Revision Planner PDF – NEToday Store',
    metaDescription: 'Download a free printable 12-week competitive exam syllabus checklist, revision planner, and mock test error log PDF from NEToday Store.',
    featured: false,
    bestseller: false,
    isBundle: false,
    isFree: true,
    status: 'published',
    tableOfContents: [
      '01. 12-Week Study Calendar Grid',
      '02. Subject Mastery Tracker',
      '03. Mock Test Error Log',
      '04. Daily Revision Checklist',
    ],
    samplePreviewNote: 'Free resource available with zero-value automated checkout.',
  },
];

export const SEO_BLOG_ARTICLES: SeoBlogArticle[] = [
  {
    id: 'blog-1',
    slug: 'how-to-plan-tripura-ldc-udc-preparation',
    title: 'How to Build an 8-Week Study Plan for Tripura LDC & UDC Exams',
    category: 'Exam Strategy',
    excerpt: 'A calm, practical weekly schedule balancing Tripura GK, General English, arithmetic, and regular revision sprints.',
    content:
      'Consistent daily preparation outperforms last-minute cramming. Start Week 1 by printing the official syllabus and marking strong versus weak chapters. Dedicate mornings to conceptual reading (English grammar and arithmetic) and evenings to Tripura General Knowledge and short timed drills. Always track incorrect answers in a single error notebook and revise it every Sunday.',
    publishedAt: '2026-12-12',
    readTime: '5 min read',
    relatedCategoryId: 'cat-ldc-udc',
  },
  {
    id: 'blog-2',
    slug: 'ats-friendly-resume-checklist-for-freshers',
    title: 'ATS-Friendly Resume Checklist for First-Time Job Applicants',
    category: 'Career Resources',
    excerpt: 'Simple formatting rules that make your CV clear to both hiring managers and automated screening tools.',
    content:
      'Keep your layout single-column with clear headings, standard fonts, and readable margins. Avoid embedding critical contact details inside images or complex multi-box tables. Use concise bullet points that begin with action verbs and quantify academic projects, internships, or volunteer outcomes wherever factual.',
    publishedAt: '2026-12-09',
    readTime: '4 min read',
    relatedCategoryId: 'cat-resume',
  },
  {
    id: 'blog-3',
    slug: 'understanding-watermarked-digital-study-pdfs',
    title: 'How Instant Digital PDF Delivery & Watermarking Work at NEToday',
    category: 'Platform Guide',
    excerpt: 'Why our store uses short-lived signed download links instead of permanent public PDF URLs or email attachments.',
    content:
      'Once payment is confirmed on our server, your account receives a purchase entitlement stored safely in Firestore. Clicking Download generates a short-lived signed link valid for 5–10 minutes and stamps a lightweight reference footer on the PDF containing your order ID and masked email. While no PDF system can completely prevent copying, this approach keeps your library secure and protects original authors.',
    publishedAt: '2026-12-04',
    readTime: '3 min read',
    relatedCategoryId: 'cat-free',
  },
];

export const SEO_FAQS = [
  {
    q: 'How do I download my study material after paying?',
    a: 'Immediately after payment verification, open Account → My Downloads. Every purchased PDF generates a short-lived secure download link (valid for 5–10 minutes) directly from our server.',
  },
  {
    q: 'Are paid PDFs sent as email attachments?',
    a: 'No. For security, confirmation emails include a direct link to your authenticated customer dashboard where downloads are verified against your order entitlement.',
  },
  {
    q: 'How many times can I download a purchased PDF?',
    a: 'The default allowance is 5 downloads per purchase so you can save a backup on both mobile and desktop. If you switch devices and need a reset, submit a support request.',
  },
  {
    q: 'Is Demo Mode using real money or live Razorpay charges?',
    a: 'No. While in Demo Mode, checkout simulates order creation, verification, and sample watermarked PDF delivery without charging real cards or UPI accounts. Live payments require administrator configuration and explicit activation.',
  },
  {
    q: 'Can downloaded PDFs be copied or remotely deleted?',
    a: 'No digital PDF protection system can completely prevent copying, and downloaded files already saved to your device cannot be remotely deleted. Refunds revoke future download access from your dashboard.',
  },
  {
    q: 'Do these materials work on low-end Android phones?',
    a: 'Yes. Every storefront page is lightweight and mobile-first, and our PDF editions are formatted cleanly for A4 printing as well as smooth mobile reading.',
  },
];

export const SEO_POLICIES: SeoPolicy[] = [
  {
    slug: 'privacy-policy',
    type: 'privacy',
    title: 'Privacy Policy',
    metaDescription: 'Read how NEToday Digital Store collects, protects, and retains customer data in compliance with Indian privacy standards.',
    updated: 'December 2026',
    sections: [
      { heading: '1. Information We Collect', body: 'We collect only the essential details required to deliver your digital purchases: name, verified email address, optional phone/state for billing, and order history. We never collect or store card numbers, CVVs, or UPI PINs.' },
      { heading: '2. How Your Data Is Protected', body: 'Customer profiles are isolated through Firebase Security Rules so only you and authorized administrators can read your personal records. Payment processing is handled via Razorpay servers once live keys are connected.' },
      { heading: '3. Data Retention & Account Deletion', body: 'You may request account deletion from your Customer Dashboard Profile section. Essential anonymized financial records may be retained strictly to comply with applicable Indian tax and accounting laws.' },
    ],
  },
  {
    slug: 'terms-and-conditions',
    type: 'terms',
    title: 'Terms and Conditions',
    metaDescription: 'Review licensing terms, INR pricing rules, and account integrity policies for NEToday Digital Store publications.',
    updated: 'December 2026',
    sections: [
      { heading: '1. Digital License Scope', body: 'Purchases grant a personal, non-transferable, non-exclusive license to download and read the digital study material for personal exam preparation or career use. Commercial redistribution or resale is prohibited.' },
      { heading: '2. Pricing & Currency', body: 'All prices are listed in Indian Rupees (INR). Applicable taxes, including GST where registered and enabled, are calculated exclusively on the server prior to payment confirmation.' },
      { heading: '3. Account Integrity', body: 'Verified email authentication is required to access purchased downloads. Administrators reserve the right to suspend accounts involved in abusive automated scraping or unauthorized distribution.' },
    ],
  },
  {
    slug: 'refund-policy',
    type: 'refund',
    title: 'Refund & Cancellation Policy',
    metaDescription: 'Understand consumer-first refund rules for defective files, duplicate charges, and failed Razorpay transactions at NEToday Digital Store.',
    updated: 'December 2026',
    sections: [
      { heading: '1. Consumer Rights First', body: 'We do not impose a blanket no-refund policy that overrides applicable consumer protection rights in India. If a digital file is defective, duplicated, significantly misrepresented, or undelivered due to technical failure, you are entitled to support and a fair resolution.' },
      { heading: '2. Duplicate Charges & Failed Payments', body: 'If money is debited during a failed or duplicate Razorpay transaction, it is reconciled and refunded to the original payment method following standard banking timelines.' },
      { heading: '3. Access After Refund', body: 'Once a refund is approved and processed, future download access to the refunded product is revoked in your dashboard. Please note that files already saved locally on a device cannot be remotely deleted.' },
    ],
  },
  {
    slug: 'delivery-policy',
    type: 'delivery',
    title: 'Digital Product Delivery Policy',
    metaDescription: 'Learn how instant PDF delivery, short-lived signed download links, and personalized watermarking work after purchase.',
    updated: 'December 2026',
    sections: [
      { heading: '1. Instant Automated Delivery', body: 'Upon verified payment confirmation (or free zero-value order checkout), download entitlements are immediately unlocked inside Account → My Downloads.' },
      { heading: '2. Signed Links & Watermarking', body: 'Paid files are never stored in public directories. Each download click issues a short-lived signed URL valid for 5–10 minutes and applies a personalized reference footer with your order ID and masked email.' },
      { heading: '3. Download Limits & Copy Notice', body: 'The default allowance is 5 downloads per order item. Legitimate buyers may request a reset via Help Centre. No PDF protection system can completely prevent copying, and downloaded files cannot be remotely deleted.' },
    ],
  },
  {
    slug: 'copyright-policy',
    type: 'copyright',
    title: 'Copyright & Content Policy',
    metaDescription: 'Editorial originality standards and notice-and-takedown procedure for NEToday Digital Store by BorokFy Technologies.',
    updated: 'December 2026',
    sections: [
      { heading: '1. Originality & Editorial Review', body: 'NEToday Digital Store prohibits copying proprietary coaching materials, copyrighted textbooks, or third-party question banks. Drafts created in our AI Product Studio undergo human editorial fact-checking and source verification before publication.' },
      { heading: '2. Notice & Takedown', body: 'If you believe any resource infringes your copyright, write to support@netoday.in with proof of ownership and the product URL for prompt review.' },
    ],
  },
  {
    slug: 'cookie-policy',
    type: 'cookie',
    title: 'Cookie & Local Storage Policy',
    metaDescription: 'How NEToday Digital Store uses essential browser local storage for shopping cart, theme preference, and sign-in continuity.',
    updated: 'December 2026',
    sections: [
      { heading: '1. Essential Storage', body: 'We use local browser storage solely for your shopping cart, light/dark display preference, and Firebase session continuity.' },
      { heading: '2. Analytics', body: 'Optional Google Analytics 4 measurement runs only when configured by the store administrator.' },
    ],
  },
  {
    slug: 'grievance-policy',
    type: 'grievance',
    title: 'Customer Grievance Policy',
    metaDescription: 'Contact details and resolution timeline for the NEToday Digital Store Grievance Officer at BorokFy Technologies, Agartala.',
    updated: 'December 2026',
    sections: [
      { heading: '1. Grievance Officer Contact', body: 'Operator: BorokFy Technologies (NEToday Digital Store), Agartala, Tripura, India. Email: support@netoday.in. Standard acknowledgment within 48 hours and resolution attempt within 7 business days.' },
    ],
  },
];

export function formatSeoINR(paise: number): string {
  if (paise === 0) return 'Free';
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
  }).format(rupees);
}
