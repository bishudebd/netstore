-- ==============================================================================
-- NETDigital / NEToday Digital Store — Migration 0006
-- Additive Super Admin CMS Revisions, Mock Tests, Question Bank, Marketing & Security Logs
-- Strictly additive: zero destructive DDL, preserves all existing 0001–0005 tables.
-- ==============================================================================

-- 1. Website Builder & Appearance Revision History (rollback / audit support)
create table if not exists public.site_config_revisions (
  id text primary key,
  revision_number integer not null check (revision_number >= 1),
  status text not null check (status in ('draft', 'published', 'archived')),
  label text not null default '',
  config jsonb not null,
  created_by uuid references auth.users(id) on delete set null,
  created_by_email text not null default '',
  published_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_site_config_revisions_status_num
  on public.site_config_revisions (status, revision_number desc);

alter table public.site_config_revisions enable row level security;

drop policy if exists "staff_read_site_revisions" on public.site_config_revisions;
create policy "staff_read_site_revisions" on public.site_config_revisions
  for select using (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid()
        and ur.role in ('super_admin', 'admin', 'product_editor', 'content_reviewer', 'marketing_manager')
    )
  );

drop policy if exists "super_admin_write_site_revisions" on public.site_config_revisions;
create policy "super_admin_write_site_revisions" on public.site_config_revisions
  for all using (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid()
        and ur.role = 'super_admin'
    )
  );

-- 2. Mock Tests & Question Bank (with workflow moderation + soft delete)
create table if not exists public.mock_tests (
  id text primary key,
  slug text not null unique,
  title text not null check (char_length(title) between 3 and 180),
  exam_category text not null,
  description text not null default '',
  duration_minutes integer not null default 15 check (duration_minutes between 1 and 240),
  marks_per_question numeric(6,2) not null default 1 check (marks_per_question > 0),
  negative_marks numeric(6,2) not null default 0 check (negative_marks >= 0),
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  language text not null default 'English',
  is_free boolean not null default true,
  price_paise integer not null default 0 check (price_paise >= 0),
  workflow_status text not null default 'draft'
    check (workflow_status in ('draft', 'pending_review', 'verified', 'published', 'rejected')),
  reviewer_notes text not null default '',
  scheduled_publish_at timestamptz,
  published_at timestamptz,
  deleted_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_mock_tests_status_active
  on public.mock_tests (workflow_status, exam_category) where deleted_at is null;

alter table public.mock_tests enable row level security;

drop policy if exists "public_read_published_mock_tests" on public.mock_tests;
create policy "public_read_published_mock_tests" on public.mock_tests
  for select using (
    (workflow_status = 'published' and deleted_at is null and (scheduled_publish_at is null or scheduled_publish_at <= now()))
    or exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid()
        and ur.role in ('super_admin', 'admin', 'product_editor', 'content_reviewer')
    )
  );

drop trigger if exists trg_mock_tests_updated_at on public.mock_tests;
create trigger trg_mock_tests_updated_at
  before update on public.mock_tests
  for each row execute function public.set_updated_at();

create table if not exists public.mock_questions (
  id text primary key,
  mock_test_id text not null references public.mock_tests(id) on delete cascade,
  question_text text not null check (char_length(question_text) between 5 and 2000),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) = 4),
  answer_index integer not null check (answer_index between 0 and 3),
  explanation text not null default '',
  subject text not null default 'General Knowledge',
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  content_hash text not null,
  workflow_status text not null default 'draft'
    check (workflow_status in ('draft', 'pending_review', 'verified', 'published', 'rejected')),
  reviewer_notes text not null default '',
  display_order integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_mock_questions_test_order
  on public.mock_questions (mock_test_id, display_order) where deleted_at is null;

create index if not exists idx_mock_questions_content_hash
  on public.mock_questions (content_hash);

alter table public.mock_questions enable row level security;

drop policy if exists "public_read_published_mock_questions" on public.mock_questions;
create policy "public_read_published_mock_questions" on public.mock_questions
  for select using (
    deleted_at is null and (
      exists (
        select 1 from public.mock_tests mt
        where mt.id = mock_test_id and mt.workflow_status = 'published' and mt.deleted_at is null
      )
      or exists (
        select 1 from public.user_roles ur
        where ur.user_id = auth.uid()
          and ur.role in ('super_admin', 'admin', 'product_editor', 'content_reviewer')
      )
    )
  );

drop trigger if exists trg_mock_questions_updated_at on public.mock_questions;
create trigger trg_mock_questions_updated_at
  before update on public.mock_questions
  for each row execute function public.set_updated_at();

create table if not exists public.mock_attempts (
  id text primary key,
  mock_test_id text not null references public.mock_tests(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  mode text not null check (mode in ('exam', 'practice')),
  answers jsonb not null default '{}'::jsonb,
  score numeric(8,2) not null default 0,
  max_score numeric(8,2) not null default 0,
  correct_count integer not null default 0,
  wrong_count integer not null default 0,
  skipped_count integer not null default 0,
  accuracy_percent numeric(5,2) not null default 0,
  time_spent_seconds integer not null default 0 check (time_spent_seconds >= 0),
  submitted_at timestamptz not null default now()
);

create index if not exists idx_mock_attempts_user on public.mock_attempts (user_id, submitted_at desc);
create index if not exists idx_mock_attempts_test on public.mock_attempts (mock_test_id, submitted_at desc);

alter table public.mock_attempts enable row level security;

drop policy if exists "users_read_own_mock_attempts" on public.mock_attempts;
create policy "users_read_own_mock_attempts" on public.mock_attempts
  for select using (
    user_id = auth.uid() or exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role in ('super_admin', 'admin')
    )
  );

-- 3. Marketing Campaigns (flash sales, promo banners, popup frequency)
create table if not exists public.marketing_campaigns (
  id text primary key,
  kind text not null check (kind in ('banner', 'flash_sale', 'popup', 'referral')),
  title text not null,
  message text not null default '',
  cta_label text not null default '',
  cta_href text not null default '',
  discount_percent integer check (discount_percent is null or (discount_percent between 0 and 95)),
  frequency text not null default 'once_per_session'
    check (frequency in ('once_per_session', 'once_per_day', 'always')),
  starts_at timestamptz,
  ends_at timestamptz,
  enabled boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.marketing_campaigns enable row level security;

drop policy if exists "public_read_active_marketing" on public.marketing_campaigns;
create policy "public_read_active_marketing" on public.marketing_campaigns
  for select using (
    enabled = true and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())
  );

-- 4. Security & Login Activity Logs (append-only, Super Admin read)
create table if not exists public.security_login_logs (
  id uuid primary key default gen_random_uuid(),
  actor_email text not null,
  actor_role text not null default 'customer',
  event_type text not null,
  ip_address text not null default '',
  user_agent text not null default '',
  success boolean not null default true,
  details text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_security_login_logs_created
  on public.security_login_logs (created_at desc);

alter table public.security_login_logs enable row level security;

drop policy if exists "super_admin_read_security_logs" on public.security_login_logs;
create policy "super_admin_read_security_logs" on public.security_login_logs
  for select using (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role = 'super_admin'
    )
  );
