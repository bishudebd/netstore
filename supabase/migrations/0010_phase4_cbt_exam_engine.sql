-- ==============================================================================
-- NETDigital / NEToday Digital Store — Migration 0010 (Phase 4)
-- Advanced Mock Test & CBT Examination Engine
-- Strictly additive: reuses existing mock_tests, mock_questions, mock_attempts
-- from 0006_super_admin_cms_mock_tests.sql without dropping or resetting data.
-- ==============================================================================

-- 1. Examination Categories
create table if not exists public.exam_categories (
  id text primary key,
  slug text not null unique,
  name text not null check (char_length(name) between 2 and 140),
  description text not null default '',
  icon text not null default 'BookOpen',
  display_order integer not null default 0,
  is_active boolean not null default true,
  verification_status text not null default 'draft'
    check (verification_status in ('draft', 'pending_review', 'verified', 'published', 'rejected')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_exam_categories_active
  on public.exam_categories (display_order, is_active) where deleted_at is null;

alter table public.exam_categories enable row level security;
drop policy if exists "public_read_published_exam_categories" on public.exam_categories;
create policy "public_read_published_exam_categories" on public.exam_categories
  for select using (
    deleted_at is null and is_active = true and verification_status = 'published'
    or exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin','admin','product_editor','content_reviewer'))
  );

-- 2. Subjects & Topics (topics support subtopics via parent_topic_id)
create table if not exists public.subjects (
  id text primary key,
  exam_category_id text references public.exam_categories(id) on delete set null,
  slug text not null unique,
  name text not null check (char_length(name) between 2 and 120),
  syllabus_summary text not null default '',
  display_order integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_subjects_category on public.subjects (exam_category_id, display_order) where deleted_at is null;
alter table public.subjects enable row level security;
drop policy if exists "public_read_subjects" on public.subjects;
create policy "public_read_subjects" on public.subjects for select using (deleted_at is null);

create table if not exists public.topics (
  id text primary key,
  subject_id text not null references public.subjects(id) on delete cascade,
  parent_topic_id text references public.topics(id) on delete set null,
  slug text not null,
  name text not null check (char_length(name) between 2 and 140),
  syllabus_notes text not null default '',
  display_order integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subject_id, slug)
);

create index if not exists idx_topics_subject on public.topics (subject_id, parent_topic_id, display_order) where deleted_at is null;
alter table public.topics enable row level security;
drop policy if exists "public_read_topics" on public.topics;
create policy "public_read_topics" on public.topics for select using (deleted_at is null);

-- 3. Examination Patterns (official references + effective dates required before verification)
create table if not exists public.exam_patterns (
  id text primary key,
  exam_category_id text references public.exam_categories(id) on delete set null,
  code text not null unique,
  name text not null check (char_length(name) between 2 and 160),
  exam_body text not null default '',
  total_questions integer not null check (total_questions between 1 and 500),
  max_marks numeric(8,2) not null check (max_marks > 0),
  duration_minutes integer not null check (duration_minutes between 1 and 360),
  negative_marking_ratio numeric(6,4) not null default 0 check (negative_marking_ratio >= 0),
  qualifying_marks numeric(8,2),
  section_timing_enabled boolean not null default false,
  lock_section_navigation boolean not null default false,
  allow_back_navigation boolean not null default true,
  sections jsonb not null default '[]'::jsonb,
  instructions text not null default '',
  official_source_reference text not null default '',
  official_effective_date date,
  is_template boolean not null default false,
  verification_status text not null default 'draft'
    check (verification_status in ('draft', 'pending_review', 'verified', 'published', 'rejected')),
  reviewer_notes text not null default '',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_exam_patterns_cat on public.exam_patterns (exam_category_id, verification_status) where deleted_at is null;
alter table public.exam_patterns enable row level security;
drop policy if exists "public_read_exam_patterns" on public.exam_patterns;
create policy "public_read_exam_patterns" on public.exam_patterns for select using (deleted_at is null);

-- 4. Centralized Question Bank
create table if not exists public.question_bank (
  id text primary key,
  question_code text not null unique,
  exam_category_id text references public.exam_categories(id) on delete set null,
  subject_id text references public.subjects(id) on delete set null,
  topic_id text references public.topics(id) on delete set null,
  subtopic_name text not null default '',
  question_type text not null default 'single_mcq'
    check (question_type in ('single_mcq', 'multiple_mcq', 'numerical', 'passage', 'image_mcq')),
  passage_text text,
  question_text text not null check (char_length(question_text) between 3 and 5000),
  question_image_url text,
  numerical_answer numeric(18,6),
  numerical_tolerance numeric(10,6) not null default 0,
  explanation text not null default '',
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  positive_marks numeric(6,2) not null default 1 check (positive_marks > 0),
  negative_marks numeric(6,2) not null default 0.25 check (negative_marks >= 0),
  language text not null default 'English',
  source_reference text not null default '',
  source_publication_date date,
  exam_year integer check (exam_year is null or (exam_year between 1990 and 2100)),
  tags text[] not null default '{}',
  content_hash text not null,
  verification_status text not null default 'draft'
    check (verification_status in ('draft', 'pending_review', 'verified', 'published', 'rejected')),
  reviewer_notes text not null default '',
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  times_served integer not null default 0,
  times_correct integer not null default 0,
  times_incorrect integer not null default 0,
  version integer not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_qbank_lookup
  on public.question_bank (exam_category_id, subject_id, topic_id, difficulty, verification_status)
  where deleted_at is null;
create index if not exists idx_qbank_hash on public.question_bank (content_hash);
create index if not exists idx_qbank_status_created on public.question_bank (verification_status, created_at desc) where deleted_at is null;

alter table public.question_bank enable row level security;
drop policy if exists "staff_only_read_question_bank" on public.question_bank;
create policy "staff_only_read_question_bank" on public.question_bank
  for select using (
    exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin','admin','product_editor','content_reviewer'))
  );

-- 5. Question Options (is_correct protected strictly behind staff/server roles!)
create table if not exists public.question_options (
  id text primary key,
  question_id text not null references public.question_bank(id) on delete cascade,
  option_index integer not null check (option_index between 0 and 9),
  option_text text not null,
  option_image_url text,
  is_correct boolean not null default false,
  unique (question_id, option_index)
);

create index if not exists idx_qoptions_qid on public.question_options (question_id, option_index);
alter table public.question_options enable row level security;
drop policy if exists "staff_only_read_question_options" on public.question_options;
create policy "staff_only_read_question_options" on public.question_options
  for select using (
    exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin','admin','product_editor','content_reviewer'))
  );

-- 6. Question Revisions (immutable history & rescore audit trail)
create table if not exists public.question_revisions (
  id text primary key,
  question_id text not null references public.question_bank(id) on delete cascade,
  version integer not null,
  snapshot jsonb not null,
  change_reason text not null default '',
  changed_by_email text not null default '',
  triggered_rescore boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_qrev_qid on public.question_revisions (question_id, version desc);
alter table public.question_revisions enable row level security;
drop policy if exists "staff_read_qrevisions" on public.question_revisions;
create policy "staff_read_qrevisions" on public.question_revisions
  for select using (
    exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin','admin','content_reviewer'))
  );

-- 7. Question Verifications (human-in-the-loop factual approval)
create table if not exists public.question_verifications (
  id text primary key,
  question_id text not null unique references public.question_bank(id) on delete cascade,
  status text not null default 'draft'
    check (status in ('draft', 'pending_review', 'verified', 'published', 'rejected')),
  answer_verified boolean not null default false,
  explanation_verified boolean not null default false,
  source_verified boolean not null default false,
  factual_review_by_human boolean not null default false,
  reviewer_email text not null default '',
  reviewer_notes text not null default '',
  reviewed_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.question_verifications enable row level security;
drop policy if exists "staff_read_qverifications" on public.question_verifications;
create policy "staff_read_qverifications" on public.question_verifications
  for select using (
    exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin','admin','content_reviewer'))
  );

-- 8. Test Series (individual bundles, subject packs, all-exam passes, free trials)
create table if not exists public.test_series (
  id text primary key,
  slug text not null unique,
  title text not null check (char_length(title) between 3 and 180),
  description text not null default '',
  exam_category_id text references public.exam_categories(id) on delete set null,
  product_id text,
  access_type text not null default 'premium'
    check (access_type in ('free', 'premium', 'bundle', 'all_exam_pass', 'subscription', 'free_trial')),
  price_paise integer not null default 0 check (price_paise >= 0),
  regular_price_paise integer not null default 0 check (regular_price_paise >= 0),
  validity_days integer not null default 365 check (validity_days between 1 and 1825),
  is_featured boolean not null default false,
  verification_status text not null default 'draft'
    check (verification_status in ('draft', 'pending_review', 'verified', 'published', 'rejected')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_test_series_active on public.test_series (verification_status, exam_category_id) where deleted_at is null;
alter table public.test_series enable row level security;
drop policy if exists "public_read_published_series" on public.test_series;
create policy "public_read_published_series" on public.test_series
  for select using (
    (deleted_at is null and verification_status = 'published')
    or exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin','admin','product_editor','content_reviewer'))
  );

-- 9. Additive columns on existing mock_tests (preserves all 0006 rows!)
alter table public.mock_tests
  add column if not exists exam_category_id text references public.exam_categories(id) on delete set null,
  add column if not exists exam_pattern_id text references public.exam_patterns(id) on delete set null,
  add column if not exists test_series_id text references public.test_series(id) on delete set null,
  add column if not exists test_type text not null default 'full_mock'
    check (test_type in ('full_mock', 'sectional', 'daily_quiz', 'current_affairs', 'practice', 'previous_year')),
  add column if not exists randomize_questions boolean not null default false,
  add column if not exists randomize_options boolean not null default false,
  add column if not exists result_release_mode text not null default 'instant'
    check (result_release_mode in ('instant', 'scheduled', 'manual')),
  add column if not exists result_release_at timestamptz,
  add column if not exists qualifying_marks numeric(8,2),
  add column if not exists max_attempts integer not null default 10,
  add column if not exists instructions text not null default '',
  add column if not exists syllabus_summary text not null default '';

-- 10. Mock Test Sections & Ordered Question Mapping
create table if not exists public.mock_test_sections (
  id text primary key,
  mock_test_id text not null references public.mock_tests(id) on delete cascade,
  name text not null,
  subject_id text references public.subjects(id) on delete set null,
  duration_minutes integer,
  cutoff_marks numeric(8,2),
  display_order integer not null default 0
);

create index if not exists idx_mt_sections_test on public.mock_test_sections (mock_test_id, display_order);
alter table public.mock_test_sections enable row level security;
drop policy if exists "public_read_mt_sections" on public.mock_test_sections;
create policy "public_read_mt_sections" on public.mock_test_sections for select using (true);

create table if not exists public.mock_test_questions (
  id text primary key,
  mock_test_id text not null references public.mock_tests(id) on delete cascade,
  section_id text references public.mock_test_sections(id) on delete set null,
  question_id text not null references public.question_bank(id) on delete restrict,
  display_order integer not null default 0,
  positive_marks_override numeric(6,2),
  negative_marks_override numeric(6,2),
  unique (mock_test_id, question_id)
);

create index if not exists idx_mt_questions_order on public.mock_test_questions (mock_test_id, section_id, display_order);
alter table public.mock_test_questions enable row level security;
drop policy if exists "staff_read_mt_questions" on public.mock_test_questions;
create policy "staff_read_mt_questions" on public.mock_test_questions
  for select using (
    exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin','admin','product_editor','content_reviewer'))
  );

-- 11. Server-Authoritative Exam Attempts (single active session + snapshot integrity)
create table if not exists public.exam_attempts (
  id text primary key,
  mock_test_id text not null references public.mock_tests(id) on delete restrict,
  user_id text not null,
  user_email text not null default '',
  display_name text not null default 'Aspirant',
  status text not null default 'active' check (status in ('active', 'submitted', 'auto_submitted', 'abandoned')),
  mode text not null default 'exam' check (mode in ('exam', 'practice')),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  submitted_at timestamptz,
  last_activity_at timestamptz not null default now(),
  question_snapshot jsonb not null,
  marking_snapshot jsonb not null,
  idempotency_key text,
  tab_switch_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_exam_attempts_user_test on public.exam_attempts (user_id, mock_test_id, status);
create index if not exists idx_exam_attempts_expires on public.exam_attempts (status, expires_at);
create unique index if not exists idx_exam_attempts_one_active
  on public.exam_attempts (user_id, mock_test_id) where status = 'active';

alter table public.exam_attempts enable row level security;
drop policy if exists "owner_read_exam_attempts" on public.exam_attempts;
create policy "owner_read_exam_attempts" on public.exam_attempts
  for select using (
    user_id = auth.uid()::text
    or exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin','admin'))
  );

-- 12. Persistent Exam Responses
create table if not exists public.exam_responses (
  id text primary key,
  attempt_id text not null references public.exam_attempts(id) on delete cascade,
  question_id text not null,
  selected_option_indices integer[] not null default '{}',
  numerical_response numeric(18,6),
  question_status text not null default 'not_visited'
    check (question_status in ('not_visited', 'unanswered', 'answered', 'marked_review', 'answered_review')),
  time_spent_seconds integer not null default 0 check (time_spent_seconds >= 0),
  updated_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

create index if not exists idx_exam_responses_attempt on public.exam_responses (attempt_id);
alter table public.exam_responses enable row level security;
drop policy if exists "owner_read_exam_responses" on public.exam_responses;
create policy "owner_read_exam_responses" on public.exam_responses
  for select using (
    exists (select 1 from public.exam_attempts a where a.id = attempt_id and (a.user_id = auth.uid()::text or exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin','admin'))))
  );

-- 13. Server-Scored Exam Results (real calculations only; audited rescore support)
create table if not exists public.exam_results (
  id text primary key,
  attempt_id text not null unique references public.exam_attempts(id) on delete cascade,
  mock_test_id text not null references public.mock_tests(id) on delete restrict,
  user_id text not null,
  total_marks numeric(8,2) not null,
  obtained_marks numeric(8,2) not null,
  positive_marks_earned numeric(8,2) not null default 0,
  negative_marks_deducted numeric(8,2) not null default 0,
  correct_count integer not null default 0,
  incorrect_count integer not null default 0,
  unattempted_count integer not null default 0,
  accuracy_percent numeric(5,2) not null default 0,
  completion_time_seconds integer not null default 0,
  subject_breakdown jsonb not null default '[]'::jsonb,
  topic_breakdown jsonb not null default '[]'::jsonb,
  is_qualified boolean,
  rescored_at timestamptz,
  rescore_reason text,
  computed_at timestamptz not null default now()
);

create index if not exists idx_exam_results_leaderboard
  on public.exam_results (mock_test_id, obtained_marks desc, accuracy_percent desc, completion_time_seconds asc);
create index if not exists idx_exam_results_user on public.exam_results (user_id, computed_at desc);

alter table public.exam_results enable row level security;
drop policy if exists "owner_read_exam_results" on public.exam_results;
create policy "owner_read_exam_results" on public.exam_results
  for select using (
    user_id = auth.uid()::text
    or exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin','admin'))
  );

-- 14. Exam Entitlements (idempotent provisioning integrated with orders/products)
create table if not exists public.exam_entitlements (
  id text primary key,
  order_id text not null,
  user_id text not null,
  user_email text not null,
  target_type text not null check (target_type in ('mock_test', 'test_series', 'all_exam_pass')),
  target_id text not null,
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked boolean not null default false,
  revoke_reason text,
  unique (order_id, target_id, user_id)
);

create index if not exists idx_exam_entitlements_user on public.exam_entitlements (user_id, target_id) where revoked = false;
alter table public.exam_entitlements enable row level security;
drop policy if exists "owner_read_exam_entitlements" on public.exam_entitlements;
create policy "owner_read_exam_entitlements" on public.exam_entitlements
  for select using (
    user_id = auth.uid()::text
    or exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin','admin'))
  );

-- 15. Scheduled Publications (Asia/Kolkata cron trigger support, idempotent key)
create table if not exists public.scheduled_publications (
  id text primary key,
  mock_test_id text references public.mock_tests(id) on delete set null,
  schedule_type text not null check (schedule_type in ('daily_quiz', 'current_affairs', 'weekly_mock', 'scheduled_premium', 'scheduled_free', 'custom')),
  title text not null,
  scheduled_for_ist text not null,
  scheduled_for_utc timestamptz not null,
  idempotency_key text not null unique,
  status text not null default 'pending'
    check (status in ('pending', 'published', 'skipped_no_questions', 'failed')),
  message text not null default '',
  executed_at timestamptz,
  created_by_email text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_scheduled_pubs_due on public.scheduled_publications (status, scheduled_for_utc);
alter table public.scheduled_publications enable row level security;
drop policy if exists "staff_read_scheduled_pubs" on public.scheduled_publications;
create policy "staff_read_scheduled_pubs" on public.scheduled_publications
  for select using (
    exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin','admin','product_editor'))
  );
