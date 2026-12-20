-- ============================================================================
-- NEToday Digital Store — Idempotent Seed Data
-- Run after applying 0001_initial_schema.sql and 0002_rls_and_storage.sql
-- ============================================================================

insert into public.categories (id, name, slug, description, display_order, status) values
  ('cat-tripura-gov', 'Tripura Government Exams', 'tripura-government-exams', 'Syllabus-aligned guides and practice manuals for state recruitment exams.', 1, 'active'),
  ('cat-tpsc', 'TPSC', 'tpsc', 'Tripura Public Service Commission preliminary and mains study packs.', 2, 'active'),
  ('cat-jrbt-c', 'JRBT Group C', 'jrbt-group-c', 'Structured notes and test practice for Joint Recruitment Board Group C.', 3, 'active'),
  ('cat-jrbt-d', 'JRBT Group D', 'jrbt-group-d', 'Concise exam preparation guides tailored for Group D aspirants.', 4, 'active'),
  ('cat-ldc-udc', 'LDC and UDC', 'ldc-and-udc', 'Complete clerical exam modules covering English, GK, and Aptitude.', 5, 'active'),
  ('cat-banking', 'Banking Exams', 'banking-exams', 'IBPS, SBI, and RRB Officer & Clerk preparation ebooks.', 6, 'active'),
  ('cat-ssc', 'SSC Exams', 'ssc-exams', 'SSC CGL, CHSL, and MTS revision guides and question sets.', 7, 'active'),
  ('cat-railway', 'Railway Exams', 'railway-exams', 'RRB NTPC and Group D study notes and speed tests.', 8, 'active'),
  ('cat-teaching', 'Teaching Exams', 'teaching-exams', 'TET, CTET, and TRBT pedagogy and subject guides.', 9, 'active'),
  ('cat-tripura-gk', 'Tripura General Knowledge', 'tripura-general-knowledge', 'History, geography, culture, polity, and economy of Tripura.', 10, 'active'),
  ('cat-current-affairs', 'Current Affairs', 'current-affairs', 'Monthly digests focusing on Northeast India and national events.', 11, 'active'),
  ('cat-reasoning', 'Reasoning', 'reasoning', 'Logical, verbal, and analytical reasoning practice sets.', 12, 'active'),
  ('cat-quant', 'Quantitative Aptitude', 'quantitative-aptitude', 'Formula sheets, worked examples, and arithmetic drills.', 13, 'active'),
  ('cat-english', 'English Language', 'english-language', 'Grammar rules, comprehension strategies, and vocabulary builders.', 14, 'active'),
  ('cat-computer', 'Computer Knowledge', 'computer-knowledge', 'Office productivity, networking, and computer fundamentals.', 15, 'active'),
  ('cat-resume', 'Resume Templates', 'resume-templates', 'ATS-friendly editable CV and cover letter templates.', 16, 'active'),
  ('cat-interview', 'Interview Preparation', 'interview-preparation', 'HR & panel interview frameworks for government and private roles.', 17, 'active'),
  ('cat-web-templates', 'Website Templates', 'website-templates', 'Clean responsive starter templates for portfolios and businesses.', 18, 'active'),
  ('cat-free', 'Free Resources', 'free-resources', 'Complimentary syllabus checklists, calendars, and sample guides.', 19, 'active'),
  ('cat-mock-test', 'Mock Test', 'mock-test', 'Printable OMR-ready mock test booklets with answer keys.', 20, 'active')
on conflict (id) do nothing;

insert into public.products (
  id, title, slug, category_id, short_description, regular_price_paise, discounted_price_paise,
  file_format, file_size, pages, version, featured, bestseller, is_bundle, is_free, status
) values
  ('prod-tripura-gk-500', 'Tripura GK 500 MCQs', 'tripura-gk-500-mcqs', 'cat-tripura-gk', 'Structured sample edition covering Tripura history, geography, polity, economy, and culture.', 14900, 9900, 'PDF (A4 Print-Ready)', '4.2 MB', 112, '1.0-demo', true, true, false, false, 'published'),
  ('prod-ldc-udc-guide', 'Tripura LDC & UDC Exam Guide', 'tripura-ldc-udc-exam-guide', 'cat-ldc-udc', 'Comprehensive preparation blueprint for LDC & UDC clerical examinations.', 29900, 19900, 'PDF (A4 Digital + Print)', '8.6 MB', 218, '1.0-demo', true, true, false, false, 'published'),
  ('prod-jrbt-group-d', 'JRBT Group D Preparation Guide', 'jrbt-group-d-preparation-guide', 'cat-jrbt-d', 'Concise, easy-to-read revision manual tailored for JRBT Group D preparation.', 22900, 14900, 'PDF (Mobile-Optimized A4)', '5.1 MB', 148, '1.0-demo', true, false, false, false, 'published'),
  ('prod-banking-exam-guide', 'IBPS & SBI Banking Exam Guide', 'ibps-sbi-banking-exam-guide', 'cat-banking', 'Quantitative aptitude, reasoning puzzles, English language, and banking awareness.', 44900, 29900, 'PDF + Formula Sheet', '11.4 MB', 296, '1.0-demo', true, true, false, false, 'published'),
  ('prod-resume-bundle', 'Professional Resume Template Bundle', 'professional-resume-template-bundle', 'cat-resume', 'Clean ATS-friendly resume layouts, cover letter guides, and checklists.', 19900, 9900, 'PDF + Editable Layout Guide', '3.4 MB', 34, '1.0-demo', false, true, false, false, 'published'),
  ('prod-tripura-mega-bundle', 'Tripura Competitive Exam Mega Bundle', 'tripura-competitive-exam-mega-bundle', 'cat-tripura-gov', 'Value bundle combining Tripura GK, LDC/UDC, JRBT Group D, and Resume Bundle.', 89600, 49900, '4 PDF Editions (Bundled)', '21.3 MB', 512, '1.0-demo', true, true, true, false, 'published'),
  ('prod-free-syllabus-tracker', '2027 Competitive Exam Syllabus & Revision Planner', 'free-exam-syllabus-revision-planner', 'cat-free', 'Complimentary printable weekly study schedule, topic tracker, and score sheet.', 0, 0, 'PDF (A4 Printable)', '1.4 MB', 24, '1.0', false, false, false, true, 'published')
on conflict (id) do nothing;

insert into public.coupons (code, type, value, min_order_paise, max_uses, expires_at, active, description) values
  ('WELCOME10', 'percentage', 10, 9900, 500, '2027-12-31', true, '10% off orders ₹99 or above'),
  ('TRIPURA50', 'fixed', 5000, 19900, 200, '2027-06-30', true, 'Flat ₹50 off orders ₹199 or above'),
  ('BUNDLE15', 'percentage', 15, 40000, 100, '2027-12-31', true, '15% off Mega Bundles and orders above ₹400')
on conflict (code) do nothing;

insert into public.email_templates (id, event, name, subject, body, enabled) values
  ('tpl-welcome', 'account_registration', 'Welcome & Verification', 'Welcome to NEToday Digital Store', 'Hello {{name}}, please verify your email address to access secure digital downloads.', true),
  ('tpl-order', 'order_confirmation', 'Order Confirmation', 'Order {{orderId}} Confirmed — NEToday Digital Store', 'Your order {{orderId}} for {{total}} is confirmed. Download securely from Account -> My Downloads. Private PDFs are never attached to emails.', true),
  ('tpl-fail', 'payment_failure', 'Payment Failed Alert', 'Action Needed: Payment Incomplete for {{orderId}}', 'We could not confirm your payment for order {{orderId}}. You may retry safely from your dashboard.', true),
  ('tpl-refund', 'refund_confirmation', 'Refund Processed', 'Refund Processed for Order {{orderId}}', 'Your refund for order {{orderId}} has been processed. Future download access has been revoked.', true),
  ('tpl-update', 'product_update', 'Product Edition Updated', 'Updated Edition Available: {{productTitle}}', 'A revised version of {{productTitle}} is available in your dashboard downloads section.', true)
on conflict (id) do nothing;

insert into public.automation_jobs (id, module, name, description, trigger_spec, enabled, quota_limit) values
  ('auto-daily-report', 'Revenue', 'Daily Sales & Fee Report', 'Aggregates captured totals, Razorpay fees, and net revenue once per day.', 'Cron: 0 18 * * * (23:30 IST)', true, 31),
  ('auto-reconcile', 'Order', 'Failed Payment Reconciliation', 'Re-checks stale pending orders against Razorpay Orders API in small batches.', 'Cron: */30 * * * *', true, 1500),
  ('auto-emails', 'Customer', 'Pending Email Queue Processor', 'Sends queued transactional emails in bounded free-tier batches with retry caps.', 'Cron: */30 * * * *', true, 1500),
  ('auto-marketing', 'Marketing', 'Scheduled Newsletter Digest', 'Prepares consent-based weekly digest for opted-in subscribers.', 'Manual / Sunday Cron', false, 100),
  ('auto-health', 'System', 'System Health & Quota Monitor', 'Verifies Supabase connectivity, secret presence, and webhook error ratios.', 'Cron: 0 * * * *', true, 750)
on conflict (id) do nothing;

insert into public.public_settings (id, store_name, tagline, announcement, announcement_visible, support_email)
values ('default', 'NEToday Digital Store', 'Your Success Starts Here.', 'Instant digital delivery for Tripura & Indian competitive exam guides.', true, 'support@netoday.in')
on conflict (id) do nothing;

insert into public.website_settings (id, maintenance_mode, default_download_limit, signed_url_ttl_minutes)
values ('default', false, 5, 8)
on conflict (id) do nothing;
