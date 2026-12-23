-- ============================================================================
-- Phase 7: NETDigital Centralized Super Admin Verification Centre
-- Strictly additive migration. Reuses existing products, mock_tests, questions,
-- orders, payments, memberships, coupons, customer_profiles, cms tables, and
-- notifications.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Unified Verification Requests (single queue across all modules)
CREATE TABLE IF NOT EXISTS public.verification_requests (
  id                TEXT PRIMARY KEY,
  module            TEXT NOT NULL CHECK (module IN (
                      'product', 'pdf_file', 'question', 'mock_test',
                      'website_page', 'website_config', 'navigation_menu',
                      'customer', 'payment', 'membership', 'coupon', 'staff_role'
                    )),
  record_id         TEXT NOT NULL,
  revision_id       TEXT,
  title             TEXT NOT NULL,
  summary           TEXT NOT NULL DEFAULT '',
  status            TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN (
                      'draft', 'pending_review', 'under_review', 'verified',
                      'approved', 'published', 'correction_required', 'rejected',
                      'scheduled', 'unpublished', 'archived'
                    )),
  priority          TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  submitted_by      TEXT NOT NULL,
  assigned_reviewer TEXT,
  requires_independent_reviewer BOOLEAN NOT NULL DEFAULT false,
  due_at            TIMESTAMPTZ,
  approved_by       TEXT,
  approved_at       TIMESTAMPTZ,
  verified_by       TEXT,
  verified_at       TIMESTAMPTZ,
  published_at      TIMESTAMPTZ,
  last_reason       TEXT NOT NULL DEFAULT '',
  validation_errors JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata          JSONB NOT NULL DEFAULT '{}'::jsonb,
  version_lock      INTEGER NOT NULL DEFAULT 1,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vr_module_status ON public.verification_requests (module, status);
CREATE INDEX IF NOT EXISTS idx_vr_record ON public.verification_requests (module, record_id);
CREATE INDEX IF NOT EXISTS idx_vr_assigned ON public.verification_requests (assigned_reviewer, status);
CREATE INDEX IF NOT EXISTS idx_vr_due ON public.verification_requests (due_at) WHERE status IN ('pending_review', 'under_review', 'correction_required');

-- 2. Customizable Module-Specific Verification Checklists
CREATE TABLE IF NOT EXISTS public.verification_checklists (
  id                TEXT PRIMARY KEY,
  module            TEXT NOT NULL,
  name              TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  enabled           BOOLEAN NOT NULL DEFAULT true,
  created_by        TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vc_module ON public.verification_checklists (module, enabled);

-- 3. Checklist Items
CREATE TABLE IF NOT EXISTS public.verification_checklist_items (
  id                TEXT PRIMARY KEY,
  checklist_id      TEXT NOT NULL REFERENCES public.verification_checklists(id) ON DELETE CASCADE,
  label             TEXT NOT NULL,
  help_text         TEXT NOT NULL DEFAULT '',
  is_mandatory      BOOLEAN NOT NULL DEFAULT true,
  sort_order        INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vci_checklist ON public.verification_checklist_items (checklist_id, sort_order);

-- 4. Checklist Results (stored against a specific revision!)
CREATE TABLE IF NOT EXISTS public.verification_results (
  id                TEXT PRIMARY KEY,
  request_id        TEXT NOT NULL REFERENCES public.verification_requests(id) ON DELETE CASCADE,
  checklist_id      TEXT NOT NULL REFERENCES public.verification_checklists(id) ON DELETE RESTRICT,
  item_id           TEXT NOT NULL REFERENCES public.verification_checklist_items(id) ON DELETE RESTRICT,
  revision_id       TEXT NOT NULL,
  passed            BOOLEAN NOT NULL DEFAULT false,
  note              TEXT NOT NULL DEFAULT '',
  checked_by        TEXT NOT NULL,
  checked_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (request_id, item_id, revision_id)
);

-- 5. Verification Reviews (reviewer comments & structured decisions)
CREATE TABLE IF NOT EXISTS public.verification_reviews (
  id                TEXT PRIMARY KEY,
  request_id        TEXT NOT NULL REFERENCES public.verification_requests(id) ON DELETE CASCADE,
  revision_id       TEXT,
  reviewer_email    TEXT NOT NULL,
  reviewer_role     TEXT NOT NULL,
  decision          TEXT NOT NULL CHECK (decision IN (
                      'comment', 'verify', 'approve', 'reject', 'correction_required', 'flag_ambiguous'
                    )),
  comment           TEXT NOT NULL DEFAULT '',
  is_internal       BOOLEAN NOT NULL DEFAULT true,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vrev_request ON public.verification_reviews (request_id, created_at DESC);

-- 6. Verification Assignments
CREATE TABLE IF NOT EXISTS public.verification_assignments (
  id                TEXT PRIMARY KEY,
  request_id        TEXT NOT NULL REFERENCES public.verification_requests(id) ON DELETE CASCADE,
  assigned_to       TEXT NOT NULL,
  assigned_by       TEXT NOT NULL,
  priority          TEXT NOT NULL DEFAULT 'normal',
  note              TEXT NOT NULL DEFAULT '',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_va_request ON public.verification_assignments (request_id, created_at DESC);

-- 7. Content Revisions (immutable snapshots for side-by-side comparison & restore)
CREATE TABLE IF NOT EXISTS public.content_revisions (
  id                TEXT PRIMARY KEY,
  module            TEXT NOT NULL,
  record_id         TEXT NOT NULL,
  revision_number   INTEGER NOT NULL,
  label             TEXT NOT NULL DEFAULT '',
  snapshot          JSONB NOT NULL,
  changed_fields    TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_material_change BOOLEAN NOT NULL DEFAULT true,
  status_at_save    TEXT NOT NULL DEFAULT 'draft',
  author_email      TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (module, record_id, revision_number)
);

CREATE INDEX IF NOT EXISTS idx_crev_lookup ON public.content_revisions (module, record_id, revision_number DESC);

-- 8. Verification History (append-only state transitions)
CREATE TABLE IF NOT EXISTS public.verification_history (
  id                TEXT PRIMARY KEY,
  request_id        TEXT NOT NULL REFERENCES public.verification_requests(id) ON DELETE CASCADE,
  revision_id       TEXT,
  actor_email       TEXT NOT NULL,
  actor_role        TEXT NOT NULL,
  previous_status   TEXT,
  new_status        TEXT NOT NULL,
  action            TEXT NOT NULL,
  reason            TEXT NOT NULL DEFAULT '',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vh_request ON public.verification_history (request_id, created_at DESC);

-- 9. Publishing Jobs (Asia/Kolkata scheduled publications, idempotent)
CREATE TABLE IF NOT EXISTS public.publishing_jobs (
  id                TEXT PRIMARY KEY,
  request_id        TEXT REFERENCES public.verification_requests(id) ON DELETE SET NULL,
  module            TEXT NOT NULL,
  record_id         TEXT NOT NULL,
  revision_id       TEXT NOT NULL,
  title             TEXT NOT NULL,
  scheduled_for_ist TEXT NOT NULL,
  scheduled_for_utc TIMESTAMPTZ NOT NULL,
  idempotency_key   TEXT NOT NULL UNIQUE,
  status            TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN (
                      'scheduled', 'published', 'cancelled', 'failed', 'invalidated'
                    )),
  message           TEXT NOT NULL DEFAULT '',
  created_by        TEXT NOT NULL,
  executed_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pj_due ON public.publishing_jobs (status, scheduled_for_utc);

-- 10. Publishing History (immutable publication log)
CREATE TABLE IF NOT EXISTS public.publishing_history (
  id                TEXT PRIMARY KEY,
  job_id            TEXT REFERENCES public.publishing_jobs(id) ON DELETE SET NULL,
  module            TEXT NOT NULL,
  record_id         TEXT NOT NULL,
  revision_id       TEXT,
  action            TEXT NOT NULL CHECK (action IN (
                      'published', 'scheduled', 'cancelled', 'unpublished', 'archived', 'restored', 'failed'
                    )),
  actor_email       TEXT NOT NULL,
  note              TEXT NOT NULL DEFAULT '',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ph_record ON public.publishing_history (module, record_id, created_at DESC);

-- 11. Immutable Admin Audit Logs (zero passwords, secrets, or sensitive PII)
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id                TEXT PRIMARY KEY,
  actor_email       TEXT NOT NULL,
  actor_role        TEXT NOT NULL,
  module            TEXT NOT NULL,
  record_id         TEXT NOT NULL DEFAULT '',
  revision_id       TEXT,
  action            TEXT NOT NULL,
  previous_status   TEXT,
  new_status        TEXT,
  reason            TEXT NOT NULL DEFAULT '',
  metadata          JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_aal_module_date ON public.admin_audit_logs (module, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_aal_actor ON public.admin_audit_logs (actor_email, created_at DESC);

-- Protect audit & history tables from ordinary UPDATE/DELETE at database level
CREATE OR REPLACE FUNCTION public.prevent_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit and verification history records are immutable.';
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_audit_immutable ON public.admin_audit_logs;
CREATE TRIGGER trg_admin_audit_immutable
  BEFORE UPDATE OR DELETE ON public.admin_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

DROP TRIGGER IF EXISTS trg_verification_history_immutable ON public.verification_history;
CREATE TRIGGER trg_verification_history_immutable
  BEFORE UPDATE OR DELETE ON public.verification_history
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

-- Row Level Security (staff/service_role only — zero public reads)
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'verification_requests',
    'verification_checklists',
    'verification_checklist_items',
    'verification_results',
    'verification_reviews',
    'verification_assignments',
    'verification_history',
    'content_revisions',
    'publishing_jobs',
    'publishing_history',
    'admin_audit_logs'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS service_role_all_%s ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY service_role_all_%s ON public.%I FOR ALL USING (auth.role() = ''service_role'') WITH CHECK (auth.role() = ''service_role'');',
      tbl, tbl
    );
  END LOOP;
END $$;
