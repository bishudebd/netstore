-- =============================================================================
-- NETDigital — Phase 6 Advanced Customer & Student Management Migration
-- Strictly additive. Reuses existing public.profiles, public.support_tickets,
-- public.support_messages, public.notifications, public.orders,
-- public.entitlements, and public.mock_attempts without resetting any data.
-- =============================================================================

-- Extend existing profiles safely
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS status_reason text,
  ADD COLUMN IF NOT EXISTS mobile_number text,
  ADD COLUMN IF NOT EXISTS mobile_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS preferred_language text NOT NULL DEFAULT 'English',
  ADD COLUMN IF NOT EXISTS target_exam text,
  ADD COLUMN IF NOT EXISTS profile_photo_url text,
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz,
  ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS anonymized_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

-- Extended customer CRM profile (for accounts outside Supabase Auth or extra metadata)
CREATE TABLE IF NOT EXISTS public.customer_profiles (
  id text PRIMARY KEY,
  user_id text UNIQUE,
  full_name text NOT NULL,
  email text NOT NULL UNIQUE,
  mobile_number text,
  email_verified boolean NOT NULL DEFAULT false,
  mobile_verified boolean NOT NULL DEFAULT false,
  account_status text NOT NULL DEFAULT 'pending_verification',
  status_reason text,
  profile_photo_url text,
  preferred_language text NOT NULL DEFAULT 'English',
  target_exam text,
  state_name text,
  password_hash text,
  role text NOT NULL DEFAULT 'customer',
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customer_preferences (
  user_id text PRIMARY KEY,
  preferred_language text NOT NULL DEFAULT 'English',
  target_exams jsonb NOT NULL DEFAULT '[]'::jsonb,
  daily_study_minutes integer NOT NULL DEFAULT 60,
  reminder_time_ist text DEFAULT '08:00',
  study_mode text NOT NULL DEFAULT 'balanced',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customer_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('email', 'mobile', 'password_reset')),
  token_hash text NOT NULL,
  target_value text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customer_sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  device_label text,
  ip_summary text,
  remember_me boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customer_admin_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id text NOT NULL,
  author_email text NOT NULL,
  note text NOT NULL,
  visibility text NOT NULL DEFAULT 'internal',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Configurable Premium Membership Plans (no auto-recurring unless separately authorized)
CREATE TABLE IF NOT EXISTS public.membership_plans (
  id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  billing_cycle text NOT NULL CHECK (billing_cycle IN ('free', 'monthly', 'quarterly', 'yearly', 'custom')),
  duration_days integer NOT NULL CHECK (duration_days > 0),
  price_paise integer NOT NULL DEFAULT 0 CHECK (price_paise >= 0),
  download_limit integer NOT NULL DEFAULT 10,
  eligible_product_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  eligible_mock_test_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  included_benefits jsonb NOT NULL DEFAULT '[]'::jsonb,
  trial_days integer NOT NULL DEFAULT 0,
  visible boolean NOT NULL DEFAULT true,
  renewable boolean NOT NULL DEFAULT true,
  auto_recurring_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.memberships (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  user_email text NOT NULL,
  plan_id text NOT NULL REFERENCES public.membership_plans(id),
  status text NOT NULL CHECK (status IN ('active', 'expired', 'cancelled', 'trial', 'pending')),
  source text NOT NULL DEFAULT 'paid_order',
  order_id text,
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  cancelled_at timestamptz,
  renewal_count integer NOT NULL DEFAULT 0,
  reason text,
  granted_by_email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.membership_entitlements (
  id text PRIMARY KEY,
  membership_id text NOT NULL REFERENCES public.memberships(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  item_type text NOT NULL CHECK (item_type IN ('product', 'mock_test', 'test_series')),
  item_id text NOT NULL,
  download_limit integer,
  downloads_used integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  expires_at timestamptz NOT NULL,
  UNIQUE (membership_id, item_type, item_id)
);

-- Student Bookmarks & Study Progress
CREATE TABLE IF NOT EXISTS public.saved_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  question_id text NOT NULL,
  subject text,
  topic text,
  question_text text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, question_id)
);

CREATE TABLE IF NOT EXISTS public.study_progress (
  user_id text NOT NULL,
  subject text NOT NULL,
  tests_completed integer NOT NULL DEFAULT 0,
  questions_attempted integer NOT NULL DEFAULT 0,
  correct_count integer NOT NULL DEFAULT 0,
  incorrect_count integer NOT NULL DEFAULT 0,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, subject)
);

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id text PRIMARY KEY,
  in_app_enabled boolean NOT NULL DEFAULT true,
  order_updates boolean NOT NULL DEFAULT true,
  exam_reminders boolean NOT NULL DEFAULT true,
  membership_alerts boolean NOT NULL DEFAULT true,
  support_replies boolean NOT NULL DEFAULT true,
  marketing_opt_in boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Extend existing support_tickets & support_messages safely
ALTER TABLE IF EXISTS public.support_tickets
  ADD COLUMN IF NOT EXISTS assigned_to text,
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS reopened_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

CREATE TABLE IF NOT EXISTS public.support_attachments (
  id text PRIMARY KEY,
  ticket_id text NOT NULL,
  uploaded_by text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  storage_path text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.privacy_requests (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  user_email text NOT NULL,
  request_type text NOT NULL CHECK (request_type IN ('data_export', 'account_deletion')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'completed', 'rejected')),
  reason text,
  reviewer_email text,
  review_note text,
  financial_records_retained boolean NOT NULL DEFAULT true,
  requested_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.customer_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id text,
  actor_email text NOT NULL,
  action text NOT NULL,
  reason text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_customer_profiles_status ON public.customer_profiles(account_status);
CREATE INDEX IF NOT EXISTS idx_customer_profiles_email ON public.customer_profiles(lower(email));
CREATE INDEX IF NOT EXISTS idx_customer_sessions_user ON public.customer_sessions(user_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_memberships_user_status ON public.memberships(user_id, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_saved_questions_user ON public.saved_questions(user_id);
CREATE INDEX IF NOT EXISTS idx_support_attachments_ticket ON public.support_attachments(ticket_id);
CREATE INDEX IF NOT EXISTS idx_privacy_requests_status ON public.privacy_requests(status, requested_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_audit_customer ON public.customer_audit_logs(customer_id, created_at DESC);

-- Enable Row Level Security (strict service-role / owner isolation)
ALTER TABLE public.customer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_admin_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.privacy_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_audit_logs ENABLE ROW LEVEL SECURITY;

-- Public read only for visible membership plans
DROP POLICY IF EXISTS membership_plans_public_read ON public.membership_plans;
CREATE POLICY membership_plans_public_read ON public.membership_plans
  FOR SELECT USING (visible = true);
