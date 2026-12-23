-- Phase 8: NETDigital Advanced SEO, Marketing & Business Automation
-- Strictly additive migration. Does NOT alter or drop existing Phases 1–7 tables.
-- Currency: INR integer paise | Timezone: Asia/Kolkata

-- 1. Global & Per-Entity SEO Settings
CREATE TABLE IF NOT EXISTS public.seo_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('global', 'homepage', 'product', 'category', 'exam', 'mock_test', 'landing_page', 'blog_post', 'free_resource')),
  entity_key text NOT NULL,
  seo_title text,
  meta_description text,
  focus_keywords text[] DEFAULT '{}'::text[],
  canonical_url text,
  og_title text,
  og_description text,
  og_image_url text,
  twitter_title text,
  twitter_description text,
  twitter_image_url text,
  robots_index boolean NOT NULL DEFAULT true,
  robots_follow boolean NOT NULL DEFAULT true,
  robots_extra text,
  breadcrumb_label text,
  schema_type text,
  robots_txt_content text,
  gsc_verification_meta text,
  gsc_property_url text,
  ga4_measurement_id text,
  gtm_container_id text,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scope, entity_key)
);

CREATE INDEX IF NOT EXISTS idx_seo_settings_scope ON public.seo_settings (scope);

-- 2. Internal Technical SEO Audit Jobs & Issues
CREATE TABLE IF NOT EXISTS public.seo_audit_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')) DEFAULT 'completed',
  triggered_by text,
  total_urls_checked integer NOT NULL DEFAULT 0,
  critical_count integer NOT NULL DEFAULT 0,
  warning_count integer NOT NULL DEFAULT 0,
  info_count integer NOT NULL DEFAULT 0,
  passed_count integer NOT NULL DEFAULT 0,
  notes text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.seo_audit_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES public.seo_audit_jobs(id) ON DELETE CASCADE,
  issue_code text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('critical', 'warning', 'info')),
  url_path text NOT NULL,
  entity_type text,
  entity_id text,
  summary text NOT NULL,
  recommendation text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_seo_audit_issues_job ON public.seo_audit_issues (job_id);
CREATE INDEX IF NOT EXISTS idx_seo_audit_issues_severity ON public.seo_audit_issues (severity);

-- 3. Safe URL Redirects (301/302/410)
CREATE TABLE IF NOT EXISTS public.redirects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_path text NOT NULL UNIQUE,
  to_path text,
  status_code integer NOT NULL CHECK (status_code IN (301, 302, 410)) DEFAULT 301,
  reason text,
  is_active boolean NOT NULL DEFAULT true,
  hit_count integer NOT NULL DEFAULT 0,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_redirects_active ON public.redirects (is_active, from_path);

-- 4. Blog & Educational Content CMS
CREATE TABLE IF NOT EXISTS public.blog_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  description text,
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.blog_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  category_id uuid REFERENCES public.blog_categories(id) ON DELETE SET NULL,
  category_slug text,
  tags text[] DEFAULT '{}'::text[],
  excerpt text,
  body_markdown text NOT NULL DEFAULT '',
  featured_image_url text,
  featured_image_alt text,
  author_name text NOT NULL DEFAULT 'NETDigital Editorial Team',
  related_product_ids text[] DEFAULT '{}'::text[],
  related_mock_test_ids text[] DEFAULT '{}'::text[],
  seo_title text,
  seo_description text,
  focus_keywords text[] DEFAULT '{}'::text[],
  canonical_url text,
  status text NOT NULL CHECK (status IN ('draft', 'pending_review', 'verified', 'scheduled', 'published', 'rejected', 'archived')) DEFAULT 'draft',
  verification_request_id text,
  human_reviewed_by text,
  human_reviewed_at timestamptz,
  scheduled_publish_at timestamptz,
  published_at timestamptz,
  deleted_at timestamptz,
  created_by text,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_status ON public.blog_posts (status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_blog_posts_category ON public.blog_posts (category_slug);

-- 5. Promotional Marketing Campaigns (Server-validated real dates)
CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  campaign_type text NOT NULL CHECK (campaign_type IN ('flash_sale', 'festival_offer', 'product_launch', 'exam_season', 'membership_promo', 'bundle_offer', 'first_purchase', 'free_resource', 'landing_page')) DEFAULT 'flash_sale',
  description text,
  banner_text text,
  cta_label text,
  cta_url text,
  coupon_code text,
  discount_percent numeric(5,2),
  discount_paise integer,
  target_product_ids text[] DEFAULT '{}'::text[],
  target_category_slugs text[] DEFAULT '{}'::text[],
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  landing_page_slug text,
  show_countdown boolean NOT NULL DEFAULT true,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_active ON public.marketing_campaigns (is_active, starts_at, ends_at);

-- 6. Marketing Consent Ledger
CREATE TABLE IF NOT EXISTS public.marketing_consent (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  customer_id text,
  channel text NOT NULL CHECK (channel IN ('email_newsletter', 'email_cart_recovery', 'email_promotions', 'free_lead_magnet')),
  consented boolean NOT NULL,
  source text NOT NULL,
  consent_text text,
  ip_hash text,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_marketing_consent_email ON public.marketing_consent (lower(email), channel);

-- 7. Email Marketing Centre
CREATE TABLE IF NOT EXISTS public.email_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  full_name text,
  customer_id text,
  status text NOT NULL CHECK (status IN ('subscribed', 'unsubscribed', 'bounced')) DEFAULT 'subscribed',
  source text NOT NULL DEFAULT 'newsletter',
  tags text[] DEFAULT '{}'::text[],
  consent_verified boolean NOT NULL DEFAULT false,
  consent_recorded_at timestamptz,
  unsubscribed_at timestamptz,
  unsubscribe_token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_subscribers_status ON public.email_subscribers (status);

CREATE TABLE IF NOT EXISTS public.email_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  template_type text NOT NULL CHECK (template_type IN ('newsletter', 'promotion', 'cart_recovery', 'welcome', 'free_resource', 'exam_alert')) DEFAULT 'newsletter',
  subject text NOT NULL,
  preview_text text,
  body_text text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.email_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  template_id uuid REFERENCES public.email_templates(id) ON DELETE SET NULL,
  subject text NOT NULL,
  audience_segment text NOT NULL CHECK (audience_segment IN ('all_subscribed', 'newsletter_only', 'free_lead_subscribers', 'exam_tag', 'customers_with_consent')) DEFAULT 'all_subscribed',
  audience_tag text,
  status text NOT NULL CHECK (status IN ('draft', 'scheduled', 'queued', 'sent', 'provider_not_configured', 'cancelled', 'failed')) DEFAULT 'draft',
  recipient_count integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  scheduled_for timestamptz,
  sent_at timestamptz,
  last_error text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.email_delivery_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid REFERENCES public.email_campaigns(id) ON DELETE SET NULL,
  abandoned_cart_id uuid,
  recipient_email text NOT NULL,
  template_type text NOT NULL,
  provider text NOT NULL DEFAULT 'resend',
  provider_message_id text,
  status text NOT NULL CHECK (status IN ('queued', 'sent', 'skipped_unsubscribed', 'skipped_no_consent', 'provider_not_configured', 'failed')),
  error_message text,
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_delivery_logs_campaign ON public.email_delivery_logs (campaign_id);

-- 8. Consent-Aware Abandoned Cart Recovery
CREATE TABLE IF NOT EXISTS public.abandoned_carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  customer_id text,
  email text,
  consented_for_recovery boolean NOT NULL DEFAULT false,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_paise integer NOT NULL DEFAULT 0,
  coupon_code text,
  recovery_token_hash text NOT NULL UNIQUE,
  recovery_token_expires_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('open', 'recovered', 'expired', 'unsubscribed', 'suppressed_no_consent')) DEFAULT 'open',
  reminder_stage integer NOT NULL DEFAULT 0,
  reminder_1h_sent_at timestamptz,
  reminder_24h_sent_at timestamptz,
  reminder_72h_sent_at timestamptz,
  recovered_order_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_abandoned_carts_status ON public.abandoned_carts (status, created_at);

-- 9. Referral Programme
CREATE TABLE IF NOT EXISTS public.referral_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  owner_customer_id text NOT NULL,
  owner_email text NOT NULL,
  reward_type text NOT NULL CHECK (reward_type IN ('fixed_paise', 'percent', 'coupon')) DEFAULT 'fixed_paise',
  reward_value integer NOT NULL DEFAULT 5000,
  min_purchase_paise integer NOT NULL DEFAULT 19900,
  max_uses integer NOT NULL DEFAULT 25,
  used_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.referral_conversions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_code_id uuid NOT NULL REFERENCES public.referral_codes(id) ON DELETE CASCADE,
  code text NOT NULL,
  referrer_customer_id text NOT NULL,
  referred_customer_id text NOT NULL,
  referred_email text NOT NULL,
  order_id text NOT NULL UNIQUE,
  order_amount_paise integer NOT NULL,
  reward_paise integer NOT NULL,
  status text NOT NULL CHECK (status IN ('pending_payment', 'rewarded', 'reversed_refund', 'rejected_fraud')) DEFAULT 'rewarded',
  reversal_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (referrer_customer_id <> referred_customer_id)
);

-- 10. Affiliate Management (Manual payout approval only)
CREATE TABLE IF NOT EXISTS public.affiliate_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_name text NOT NULL,
  email text NOT NULL UNIQUE,
  website_or_channel text,
  tracking_code text NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')) DEFAULT 'pending',
  default_commission_percent numeric(5,2) NOT NULL DEFAULT 10.00,
  product_commission_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.affiliate_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES public.affiliate_accounts(id) ON DELETE CASCADE,
  order_id text NOT NULL,
  product_id text NOT NULL,
  order_amount_paise integer NOT NULL,
  commission_percent numeric(5,2) NOT NULL,
  commission_paise integer NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'reversed_refund', 'paid')) DEFAULT 'pending',
  reversal_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, product_id)
);

CREATE TABLE IF NOT EXISTS public.affiliate_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES public.affiliate_accounts(id) ON DELETE CASCADE,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  commission_ids uuid[] DEFAULT '{}'::uuid[],
  status text NOT NULL CHECK (status IN ('pending_approval', 'approved_manual', 'marked_paid', 'rejected')) DEFAULT 'pending_approval',
  reference_note text,
  reviewed_by text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 11. First-Party Privacy-Safe Analytics Events (Zero PII)
CREATE TABLE IF NOT EXISTS public.analytics_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name text NOT NULL CHECK (event_name IN (
    'product_view', 'add_to_cart', 'begin_checkout', 'purchase',
    'free_download', 'mock_test_start', 'mock_test_complete',
    'membership_purchase', 'coupon_applied', 'referral_conversion',
    'blog_view', 'social_share'
  )),
  entity_type text,
  entity_id text,
  order_id text,
  value_paise integer,
  coupon_code text,
  source_channel text,
  dedup_key text UNIQUE,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_name_date ON public.analytics_events (event_name, created_at DESC);

-- 12. Business Automation Centre (Idempotent Cron Trigger Compatible)
CREATE TABLE IF NOT EXISTS public.automation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  trigger_event text NOT NULL CHECK (trigger_event IN (
    'order_verified', 'cart_abandoned', 'scheduled_blog_due',
    'seo_audit_weekly', 'membership_expiring_soon', 'refund_completed'
  )),
  action_type text NOT NULL CHECK (action_type IN (
    'queue_email_reminder', 'run_seo_audit', 'flag_scheduled_content_for_check',
    'reverse_referral_commission', 'log_internal_alert'
  )),
  is_enabled boolean NOT NULL DEFAULT false,
  test_mode boolean NOT NULL DEFAULT true,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  rate_limit_per_hour integer NOT NULL DEFAULT 60,
  last_run_at timestamptz,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.automation_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid NOT NULL REFERENCES public.automation_rules(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed', 'skipped')) DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  test_mode boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.automation_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid NOT NULL REFERENCES public.automation_rules(id) ON DELETE CASCADE,
  job_id uuid REFERENCES public.automation_jobs(id) ON DELETE SET NULL,
  status text NOT NULL CHECK (status IN ('success', 'simulated_test', 'skipped', 'failed')),
  message text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_logs_rule ON public.automation_logs (rule_id, created_at DESC);

-- Enable Row Level Security across all Phase 8 tables (server service_role bypasses RLS)
ALTER TABLE public.seo_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seo_audit_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seo_audit_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.redirects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_consent ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_delivery_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abandoned_carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_conversions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_logs ENABLE ROW LEVEL SECURITY;

-- Public read-only policies for published blog content and active campaigns only
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'blog_categories' AND policyname = 'Public read active blog categories') THEN
    CREATE POLICY "Public read active blog categories" ON public.blog_categories FOR SELECT USING (is_active = true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'blog_posts' AND policyname = 'Public read published blog posts') THEN
    CREATE POLICY "Public read published blog posts" ON public.blog_posts FOR SELECT USING (status = 'published' AND deleted_at IS NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'marketing_campaigns' AND policyname = 'Public read active campaigns') THEN
    CREATE POLICY "Public read active campaigns" ON public.marketing_campaigns FOR SELECT USING (is_active = true AND now() BETWEEN starts_at AND ends_at);
  END IF;
END $$;
