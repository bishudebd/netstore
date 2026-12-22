-- =============================================================================
-- Migration 0009: Phase 3 – Digital Product Management & Secure PDF Delivery
-- STRICTLY ADDITIVE — zero destructive DDL, zero duplicate tables.
-- Reuses existing products, categories, orders, and user_roles tables.
-- =============================================================================

-- 1. Extend public.products with full Phase 3 metadata & workflow fields
alter table if exists public.products
  add column if not exists exam_name text,
  add column if not exists exam_year text,
  add column if not exists subject text,
  add column if not exists question_count integer check (question_count is null or question_count >= 0),
  add column if not exists gallery_images jsonb not null default '[]'::jsonb,
  add column if not exists sale_start_at timestamptz,
  add column if not exists sale_end_at timestamptz,
  add column if not exists seo_image text,
  add column if not exists scheduled_publish_at timestamptz,
  add column if not exists verification_status text not null default 'draft'
    check (verification_status in ('draft', 'pending_review', 'verified', 'published', 'rejected', 'correction_required', 'archived', 'unpublished')),
  add column if not exists visibility text not null default 'public'
    check (visibility in ('public', 'hidden', 'unlisted')),
  add column if not exists release_notes text,
  add column if not exists views_count integer not null default 0 check (views_count >= 0),
  add column if not exists deleted_at timestamptz;

create index if not exists idx_products_published_visibility
  on public.products (status, visibility, created_at desc)
  where deleted_at is null;

create index if not exists idx_products_category_active
  on public.products (category_id, status)
  where deleted_at is null;

-- 2. Extend public.categories (alias view public.product_categories provided for compatibility)
alter table if exists public.categories
  add column if not exists icon_name text default 'BookOpen',
  add column if not exists cover_image text,
  add column if not exists seo_title text,
  add column if not exists meta_description text,
  add column if not exists featured boolean not null default false,
  add column if not exists deleted_at timestamptz;

create index if not exists idx_categories_parent_order
  on public.categories (parent_id, sort_order)
  where deleted_at is null;

-- 3. Product Gallery Media
create table if not exists public.product_media (
  id text primary key,
  product_id text not null references public.products(id) on delete cascade,
  url text not null,
  alt_text text not null default '',
  media_type text not null default 'gallery' check (media_type in ('cover', 'gallery', 'seo')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_media_product
  on public.product_media (product_id, sort_order);

-- 4. Private Digital Files Registry (strictly separated from public images)
create table if not exists public.product_files (
  id text primary key,
  product_id text not null references public.products(id) on delete cascade,
  kind text not null check (kind in ('main_pdf', 'sample_pdf')),
  source_type text not null check (source_type in ('upload', 'url')),
  file_name text not null,
  storage_key text not null,
  external_url text,
  mime_type text not null default 'application/pdf',
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  sha256 text,
  version text not null default '1.0',
  is_active boolean not null default true,
  uploaded_by text not null,
  uploaded_at timestamptz not null default now()
);

create index if not exists idx_product_files_product_kind
  on public.product_files (product_id, kind, is_active);

-- 5. Product Version History (preserves older editions & customer access)
create table if not exists public.product_versions (
  id text primary key,
  product_id text not null references public.products(id) on delete cascade,
  version text not null,
  release_date timestamptz not null default now(),
  change_notes text not null default '',
  file_id text references public.product_files(id) on delete set null,
  file_name text not null default '',
  size_label text not null default '',
  sha256 text,
  uploaded_by text not null,
  is_current boolean not null default false,
  update_eligible boolean not null default true,
  unique (product_id, version)
);

create index if not exists idx_product_versions_product_date
  on public.product_versions (product_id, release_date desc);

-- 6. Product Entitlements (idempotent per order + product + user)
create table if not exists public.product_entitlements (
  id text primary key,
  user_id text not null,
  user_email text not null,
  order_id text not null,
  product_id text not null references public.products(id) on delete restrict,
  product_title text not null,
  purchased_version text not null default '1.0',
  current_version text not null default '1.0',
  file_format text not null default 'PDF',
  file_size text not null default '',
  downloads_used integer not null default 0 check (downloads_used >= 0),
  download_limit integer not null default 5 check (download_limit >= 1),
  expires_at timestamptz not null,
  revoked boolean not null default false,
  revoke_reason text,
  created_at timestamptz not null default now(),
  unique (order_id, product_id, user_id)
);

create index if not exists idx_product_entitlements_user
  on public.product_entitlements (user_id, created_at desc);

create index if not exists idx_product_entitlements_email
  on public.product_entitlements (lower(user_email));

-- 7. Product Verification Workflow & Checklist
create table if not exists public.product_verifications (
  id text primary key,
  product_id text not null unique references public.products(id) on delete cascade,
  status text not null default 'draft'
    check (status in ('draft', 'pending_review', 'verified', 'published', 'rejected', 'correction_required', 'archived', 'unpublished')),
  checklist jsonb not null default '{"descriptionReviewed":false,"pricingVerified":false,"fileIntegrityVerified":false,"contentFactChecked":false,"sampleChecked":false}'::jsonb,
  reviewer_notes text not null default '',
  reviewer_email text,
  verified_at timestamptz,
  history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 8. Short-Lived Download Tokens Ledger
create table if not exists public.download_tokens (
  token_id text primary key,
  product_id text not null references public.products(id) on delete cascade,
  order_id text not null,
  user_id text not null,
  buyer_email text not null,
  kind text not null check (kind in ('main_pdf', 'sample_pdf', 'admin_preview')),
  watermark_ref text not null default '',
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked boolean not null default false,
  used_count integer not null default 0 check (used_count >= 0)
);

create index if not exists idx_download_tokens_expires
  on public.download_tokens (expires_at) where revoked = false;

-- 9. Download Audit Logs
create table if not exists public.download_logs (
  id text primary key,
  token_id text,
  user_id text not null,
  user_email text not null,
  order_id text not null,
  product_id text not null,
  product_title text not null,
  kind text not null check (kind in ('main_pdf', 'sample_pdf', 'admin_preview')),
  watermark_ref text not null default '',
  ip_summary text not null default '',
  user_agent_summary text not null default '',
  status text not null check (status in ('served', 'blocked_expired', 'blocked_revoked', 'blocked_limit', 'blocked_unauth')),
  suspicious_flag boolean not null default false,
  downloaded_at timestamptz not null default now()
);

create index if not exists idx_download_logs_product_time
  on public.download_logs (product_id, downloaded_at desc);

create index if not exists idx_download_logs_user_time
  on public.download_logs (user_id, downloaded_at desc);

-- 10. Row Level Security (strict isolation; writes via service_role/server)
alter table public.product_media enable row level security;
alter table public.product_files enable row level security;
alter table public.product_versions enable row level security;
alter table public.product_entitlements enable row level security;
alter table public.product_verifications enable row level security;
alter table public.download_tokens enable row level security;
alter table public.download_logs enable row level security;

drop policy if exists "product_media_public_read" on public.product_media;
create policy "product_media_public_read" on public.product_media
  for select using (true);

drop policy if exists "product_files_staff_only" on public.product_files;
create policy "product_files_staff_only" on public.product_files
  for select using (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role in ('super_admin', 'admin', 'product_editor', 'content_reviewer')
    )
  );

drop policy if exists "product_entitlements_owner_read" on public.product_entitlements;
create policy "product_entitlements_owner_read" on public.product_entitlements
  for select using (user_id = auth.uid()::text);

drop policy if exists "download_logs_owner_read" on public.download_logs;
create policy "download_logs_owner_read" on public.download_logs
  for select using (user_id = auth.uid()::text);

drop policy if exists "product_verifications_staff_read" on public.product_verifications;
create policy "product_verifications_staff_read" on public.product_verifications
  for select using (
    exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role in ('super_admin', 'admin', 'product_editor', 'content_reviewer')
    )
  );

-- Service-role write policies
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'product_media', 'product_files', 'product_versions',
    'product_entitlements', 'product_verifications', 'download_tokens', 'download_logs'
  ] loop
    execute format('drop policy if exists "%s_service_write" on public.%I', tbl, tbl);
    execute format(
      'create policy "%s_service_write" on public.%I for all using (auth.role() = ''service_role'') with check (auth.role() = ''service_role'')',
      tbl, tbl
    );
  end loop;
end $$;
