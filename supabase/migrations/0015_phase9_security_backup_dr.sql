-- Phase 9: NETDigital Advanced Security, Backup & Disaster Recovery
-- Strictly additive migration. Reuses public.admin_audit_logs from 0013_phase7_verification_centre.sql.
-- Does NOT drop, alter, or reset any existing Phases 1–8 tables or records.
-- Timezone: Asia/Kolkata

-- 1. Admin Security Policy Settings
CREATE TABLE IF NOT EXISTS public.admin_security_settings (
  id text PRIMARY KEY DEFAULT 'default',
  enforce_admin_2fa boolean NOT NULL DEFAULT false,
  reauth_max_age_minutes integer NOT NULL DEFAULT 15 CHECK (reauth_max_age_minutes BETWEEN 5 AND 60),
  session_ttl_hours integer NOT NULL DEFAULT 12 CHECK (session_ttl_hours BETWEEN 1 AND 72),
  max_failed_logins integer NOT NULL DEFAULT 5 CHECK (max_failed_logins BETWEEN 3 AND 20),
  lockout_minutes integer NOT NULL DEFAULT 15 CHECK (lockout_minutes BETWEEN 5 AND 120),
  turnstile_enabled_login boolean NOT NULL DEFAULT false,
  turnstile_enabled_register boolean NOT NULL DEFAULT false,
  turnstile_enabled_public_forms boolean NOT NULL DEFAULT false,
  csp_mode text NOT NULL CHECK (csp_mode IN ('report_only', 'enforce')) DEFAULT 'report_only',
  hsts_enabled boolean NOT NULL DEFAULT true,
  backup_retention_days integer NOT NULL DEFAULT 30 CHECK (backup_retention_days BETWEEN 7 AND 365),
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Super Admin TOTP Two-Factor Authentication (encrypted secret only)
CREATE TABLE IF NOT EXISTS public.admin_two_factor (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_email text NOT NULL UNIQUE,
  issuer text NOT NULL DEFAULT 'NETDigital',
  encrypted_secret text NOT NULL,
  secret_iv text NOT NULL,
  secret_tag text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  last_used_step bigint,
  last_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_recovery_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_email text NOT NULL,
  code_hash text NOT NULL UNIQUE,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_recovery_codes_email ON public.admin_recovery_codes (lower(admin_email)) WHERE used_at IS NULL;

-- 3. Security Events (append-only audit stream, redacted metadata)
CREATE TABLE IF NOT EXISTS public.security_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text,
  event_type text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('info', 'low', 'medium', 'high', 'critical')) DEFAULT 'info',
  actor_email text,
  actor_role text,
  ip_hash text,
  user_agent text,
  route_path text,
  status_code integer,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_security_events_created ON public.security_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_severity ON public.security_events (severity, created_at DESC);

-- 4. Login Attempts & Progressive Delay / Lockout Tracking
CREATE TABLE IF NOT EXISTS public.login_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_hash text NOT NULL,
  ip_hash text NOT NULL,
  success boolean NOT NULL DEFAULT false,
  failure_reason text,
  attempt_count_window integer NOT NULL DEFAULT 1,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_key ON public.login_attempts (email_hash, ip_hash, created_at DESC);

-- 5. Internal Security Alerts (deduplicated, acknowledgment & resolution history)
CREATE TABLE IF NOT EXISTS public.security_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedup_key text NOT NULL UNIQUE,
  category text NOT NULL CHECK (category IN (
    'failed_admin_login', 'suspicious_account', 'unauthorized_admin_request',
    'payment_verification_failure', 'unexpected_entitlement_change',
    'backup_failure', 'database_failure', 'storage_failure',
    'scheduled_job_failure', 'critical_app_error', 'payment_webhook_failure'
  )),
  severity text NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')) DEFAULT 'medium',
  title text NOT NULL,
  summary text NOT NULL,
  occurrence_count integer NOT NULL DEFAULT 1,
  status text NOT NULL CHECK (status IN ('open', 'acknowledged', 'resolved')) DEFAULT 'open',
  acknowledged_by text,
  acknowledged_at timestamptz,
  resolved_by text,
  resolved_at timestamptz,
  resolution_note text,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_security_alerts_status ON public.security_alerts (status, severity, last_seen_at DESC);

-- 6. Database Backup Records & Private File Backup Manifests
CREATE TABLE IF NOT EXISTS public.backup_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_type text NOT NULL CHECK (backup_type IN ('database_snapshot', 'database_manual_export', 'file_manifest', 'pre_restore_checkpoint', 'provider_time_travel')),
  provider text NOT NULL DEFAULT 'local_preview_store',
  status text NOT NULL CHECK (status IN ('completed', 'failed', 'requires_manual_cli', 'verified')) DEFAULT 'completed',
  storage_ref text,
  is_encrypted boolean NOT NULL DEFAULT false,
  integrity_sha256 text,
  size_bytes bigint NOT NULL DEFAULT 0,
  record_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  db_schema_version text,
  retention_until timestamptz,
  notes text,
  triggered_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_backup_records_created ON public.backup_records (created_at DESC);

CREATE TABLE IF NOT EXISTS public.backup_manifests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_id uuid REFERENCES public.backup_records(id) ON DELETE CASCADE,
  total_files integer NOT NULL DEFAULT 0,
  total_bytes bigint NOT NULL DEFAULT 0,
  manifest_sha256 text NOT NULL,
  entries jsonb NOT NULL DEFAULT '[]'::jsonb,
  storage_bucket text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Disaster Recovery History
CREATE TABLE IF NOT EXISTS public.recovery_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_id uuid REFERENCES public.backup_records(id) ON DELETE SET NULL,
  environment text NOT NULL CHECK (environment IN ('isolated_staging', 'local_verification', 'production_manual_runbook')),
  status text NOT NULL CHECK (status IN ('planned', 'dry_run_passed', 'completed', 'failed', 'aborted')) DEFAULT 'dry_run_passed',
  pre_restore_backup_id uuid,
  reauthenticated_with_2fa boolean NOT NULL DEFAULT false,
  initiated_by text NOT NULL,
  confirmation_phrase text,
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 8. System Health Checks & Application Error Logs
CREATE TABLE IF NOT EXISTS public.system_health_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  component text NOT NULL,
  status text NOT NULL CHECK (status IN ('healthy', 'degraded', 'unavailable', 'unconfigured')),
  latency_ms integer,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  checked_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_health_checks_time ON public.system_health_checks (checked_at DESC);

CREATE TABLE IF NOT EXISTS public.application_error_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text,
  source text NOT NULL CHECK (source IN ('api', 'database', 'auth', 'payment', 'webhook', 'pdf_delivery', 'exam', 'cron', 'backup', 'deployment', 'csp_report')),
  severity text NOT NULL CHECK (severity IN ('warning', 'error', 'critical')) DEFAULT 'error',
  route_path text,
  error_code text,
  message text NOT NULL,
  redacted_context jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_error_logs_created ON public.application_error_logs (created_at DESC);

-- 9. Emergency Maintenance Controls
CREATE TABLE IF NOT EXISTS public.maintenance_settings (
  id text PRIMARY KEY DEFAULT 'default',
  storefront_maintenance boolean NOT NULL DEFAULT false,
  disable_registrations boolean NOT NULL DEFAULT false,
  disable_new_purchases boolean NOT NULL DEFAULT false,
  pause_marketing_automation boolean NOT NULL DEFAULT false,
  pause_scheduled_publishing boolean NOT NULL DEFAULT false,
  restrict_downloads boolean NOT NULL DEFAULT false,
  maintenance_message text NOT NULL DEFAULT 'NETDigital is undergoing scheduled maintenance. Existing orders and payment webhooks continue safely.',
  keep_webhooks_active boolean NOT NULL DEFAULT true,
  keep_admin_active boolean NOT NULL DEFAULT true,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 10. Deployment History Records
CREATE TABLE IF NOT EXISTS public.deployment_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_version text NOT NULL,
  git_commit text,
  branch text NOT NULL DEFAULT 'main',
  environment text NOT NULL CHECK (environment IN ('preview', 'staging', 'production')) DEFAULT 'production',
  worker_name text NOT NULL DEFAULT 'netstore',
  migration_version text,
  status text NOT NULL CHECK (status IN ('deployed', 'verified', 'rolled_back', 'failed')) DEFAULT 'deployed',
  notes text,
  deployed_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable Row Level Security (only server service_role accesses Phase 9 security/backup tables)
ALTER TABLE public.admin_security_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_two_factor ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_recovery_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_manifests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recovery_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_health_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_error_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deployment_records ENABLE ROW LEVEL SECURITY;

-- Protect admin_audit_logs from accidental ordinary UPDATE/DELETE via trigger
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'admin_audit_logs records are append-only and cannot be modified or deleted.';
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'admin_audit_logs') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_admin_audit_logs_immutable') THEN
      CREATE TRIGGER trg_admin_audit_logs_immutable
        BEFORE UPDATE OR DELETE ON public.admin_audit_logs
        FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();
    END IF;
  END IF;
END $$;
