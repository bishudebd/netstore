-- =============================================================================
-- Migration 0008: Phase 2 – NETDigital Dynamic Website Builder & Live Customizer
-- STRICTLY ADDITIVE — zero destructive DDL, zero duplicate tables.
-- Reuses existing tables from 0001–0007:
--   cms_pages, navigation_menus, media_library, site_config_revisions,
--   homepage_sections, website_settings, public_settings
-- =============================================================================

-- 1. Extend existing public.cms_pages with full dynamic page builder columns
alter table public.cms_pages
  add column if not exists is_homepage boolean not null default false,
  add column if not exists sections jsonb not null default '[]'::jsonb,
  add column if not exists scheduled_publish_at timestamptz,
  add column if not exists trashed_at timestamptz,
  add column if not exists version integer not null default 1 check (version >= 1);

-- Expand status check safely to include verified, scheduled, trashed
alter table public.cms_pages drop constraint if exists cms_pages_status_check;
alter table public.cms_pages
  add constraint cms_pages_status_check
  check (status in ('draft', 'under_review', 'verified', 'scheduled', 'published', 'archived', 'trashed'));

create index if not exists idx_cms_pages_published_slug
  on public.cms_pages (slug) where status = 'published' and trashed_at is null;

-- 2. Extend existing public.navigation_menus with dropdown & visibility metadata
alter table public.navigation_menus
  add column if not exists children jsonb not null default '[]'::jsonb,
  add column if not exists menu_version integer not null default 1;

-- 3. Extend existing public.media_library for public website assets separated from paid PDFs
alter table public.media_library
  add column if not exists storage_key text,
  add column if not exists mime_type text check (mime_type is null or mime_type in ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  add column if not exists size_bytes integer check (size_bytes is null or size_bytes >= 0),
  add column if not exists alt_text text not null default '',
  add column if not exists category text not null default 'general'
    check (category in ('banner', 'logo', 'product_cover', 'general')),
  add column if not exists is_public boolean not null default true,
  add column if not exists usage_refs jsonb not null default '[]'::jsonb;

create index if not exists idx_media_library_public_category
  on public.media_library (category, created_at desc) where is_public = true;

-- 4. Publish History log (Draft -> Preview -> Verify -> Publish -> Restore audit trail)
create table if not exists public.cms_publish_history (
  id text primary key,
  revision_number integer not null check (revision_number >= 1),
  action text not null check (action in ('verified', 'published', 'restored', 'reset')),
  label text not null default '',
  actor_email text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_cms_publish_history_created
  on public.cms_publish_history (created_at desc);

-- 5. Centralized Theme Settings table (versioned global appearance tokens)
create table if not exists public.cms_theme_settings (
  id text primary key default 'default',
  tokens jsonb not null default '{}'::jsonb,
  version integer not null default 1 check (version >= 1),
  updated_by text not null default 'bishudeb@netoday.in',
  updated_at timestamptz not null default now()
);

-- 6. Row Level Security on new tables
alter table public.cms_publish_history enable row level security;
alter table public.cms_theme_settings enable row level security;

drop policy if exists "cms_publish_history_staff_read" on public.cms_publish_history;
create policy "cms_publish_history_staff_read" on public.cms_publish_history
  for select using (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role in ('super_admin', 'admin')
    )
  );

drop policy if exists "cms_publish_history_service_write" on public.cms_publish_history;
create policy "cms_publish_history_service_write" on public.cms_publish_history
  for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

drop policy if exists "cms_theme_settings_public_read" on public.cms_theme_settings;
create policy "cms_theme_settings_public_read" on public.cms_theme_settings
  for select using (true);

drop policy if exists "cms_theme_settings_service_write" on public.cms_theme_settings;
create policy "cms_theme_settings_service_write" on public.cms_theme_settings
  for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
