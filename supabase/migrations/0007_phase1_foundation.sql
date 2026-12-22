-- =============================================================================
-- Migration 0007: Phase 1 – NETDigital Super Admin Foundation
-- STRICTLY ADDITIVE — zero destructive DDL, zero duplicate tables.
-- Reuses existing tables from 0001–0006:
--   website_settings, public_settings, homepage_sections, media_library,
--   site_config_revisions, roles, permissions, role_permissions, user_roles,
--   audit_logs, security_login_logs, profiles, orders, payments, products,
--   categories, mock_tests, mock_questions, coupons, notifications, seo_metadata
-- =============================================================================

-- 1. Additive profile columns for Admin Profile & Security settings
alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists bio text,
  add column if not exists two_factor_enabled boolean not null default false,
  add column if not exists last_login_at timestamptz,
  add column if not exists session_timeout_minutes integer not null default 60
    check (session_timeout_minutes between 15 and 1440);

-- 2. Navigation Menus (header, footer, mobile)
create table if not exists public.navigation_menus (
  id text primary key,
  location text not null check (location in ('header', 'footer', 'mobile')),
  label text not null,
  href text not null,
  parent_id text references public.navigation_menus(id) on delete set null,
  sort_order integer not null default 0,
  enabled boolean not null default true,
  open_in_new_tab boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_navigation_menus_location_order
  on public.navigation_menus (location, sort_order) where enabled = true;

-- 3. CMS Pages metadata (custom informational / landing / policy pages)
create table if not exists public.cms_pages (
  id text primary key,
  slug text not null unique,
  title text not null,
  summary text not null default '',
  status text not null default 'draft' check (status in ('draft', 'under_review', 'published', 'archived')),
  seo_title text not null default '',
  meta_description text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_cms_pages_status on public.cms_pages (status);

-- 4. Centralized Verification Centre queue
create table if not exists public.verification_requests (
  id text primary key,
  entity_type text not null check (entity_type in ('product', 'mock_test', 'page', 'media', 'staff_role')),
  entity_id text not null,
  title text not null,
  summary text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'restored')),
  requested_by text not null,
  reviewed_by text,
  review_note text not null default '',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_verification_requests_status
  on public.verification_requests (status, created_at desc);

-- 5. Active Admin Session Management (stores SHA-256 hash only — never raw tokens)
create table if not exists public.admin_sessions (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  actor_email text not null,
  token_hash text not null,
  device_label text not null default 'Web Browser',
  ip_summary text not null default 'hidden',
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists idx_admin_sessions_actor_active
  on public.admin_sessions (actor_email, last_seen_at desc) where revoked_at is null;

-- 6. Seed exact Phase 1 granular action permissions (idempotent)
insert into public.permissions (id, description) values
  ('view', 'View administrative modules and records'),
  ('add', 'Create new records, drafts, and uploads'),
  ('edit', 'Modify existing records and settings'),
  ('delete', 'Delete or archive records'),
  ('restore', 'Restore archived records or content revisions'),
  ('verify', 'Perform factual/content verification checks'),
  ('approve', 'Approve items submitted to Verification Centre'),
  ('reject', 'Reject items with review notes'),
  ('publish', 'Publish content, products, or tests live'),
  ('unpublish', 'Unpublish live content back to draft'),
  ('export', 'Export authorized reports and directories (CSV)'),
  ('manage_permissions', 'Manage staff roles and permission matrices')
on conflict (id) do nothing;

-- Grant all 12 Phase 1 permissions to super_admin
insert into public.role_permissions (role_id, permission_id)
select 'super_admin', p.id from public.permissions p
where p.id in (
  'view','add','edit','delete','restore','verify',
  'approve','reject','publish','unpublish','export','manage_permissions'
)
on conflict do nothing;

-- Grant safe operational subset to admin (no manage_permissions escalation)
insert into public.role_permissions (role_id, permission_id)
select 'admin', p.id from public.permissions p
where p.id in (
  'view','add','edit','delete','restore','verify',
  'approve','reject','publish','unpublish','export'
)
on conflict do nothing;

-- 7. Row Level Security on new tables
alter table public.navigation_menus enable row level security;
alter table public.cms_pages enable row level security;
alter table public.verification_requests enable row level security;
alter table public.admin_sessions enable row level security;

drop policy if exists "nav_menus_public_read" on public.navigation_menus;
create policy "nav_menus_public_read" on public.navigation_menus
  for select using (enabled = true);

drop policy if exists "cms_pages_public_read" on public.cms_pages;
create policy "cms_pages_public_read" on public.cms_pages
  for select using (status = 'published');

drop policy if exists "verification_requests_service_only" on public.verification_requests;
create policy "verification_requests_service_only" on public.verification_requests
  for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

drop policy if exists "admin_sessions_service_only" on public.admin_sessions;
create policy "admin_sessions_service_only" on public.admin_sessions
  for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
