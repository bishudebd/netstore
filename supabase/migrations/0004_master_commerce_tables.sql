-- ============================================================================
-- NEToday Store — Master Commerce & SEO Extension Migration (Additive Only)
-- Non-destructive: preserves all tables, data, RPCs & RLS in 0001–0003.
-- Currency: Integer paise (INR 1 = 100 paise)
-- Time zone: Asia/Kolkata (timestamps stored in UTC TIMESTAMPTZ)
-- ============================================================================

-- 1. Normalized RBAC catalog tables (extends enum public.app_role)
create table if not exists public.roles (
  id text primary key,
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '',
  is_staff boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.permissions (
  id text primary key,
  module text not null,
  action text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.role_permissions (
  role_id text not null references public.roles(id) on delete cascade,
  permission_id text not null references public.permissions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (role_id, permission_id)
);

-- Seed baseline role definitions safely
insert into public.roles (id, name, description, is_staff)
values
  ('super_admin', 'Super Admin', 'Full platform, security, RBAC, and billing control.', true),
  ('admin', 'Store Admin', 'Catalogue, orders, customers, and operations management.', true),
  ('product_editor', 'Product Editor', 'Create and update study materials and metadata.', true),
  ('content_reviewer', 'Content Reviewer', 'Review drafts and educational accuracy before publishing.', true),
  ('marketing_manager', 'Marketing Manager', 'Coupons, campaigns, newsletter, and SEO metadata.', true),
  ('customer_support', 'Customer Support', 'Resolve customer tickets, download issues, and enquiries.', true),
  ('finance_manager', 'Finance Manager', 'View payments, invoices, GST summaries, and refunds.', true),
  ('customer', 'Customer', 'Registered student or aspirant account.', false)
on conflict (id) do nothing;

-- 2. Product Gallery, Versioning & Multi-Category Joins
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  image_url text not null,
  alt_text text not null default '',
  display_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_images_product on public.product_images(product_id, display_order);

create table if not exists public.product_versions (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  version text not null,
  changelog text not null default '',
  pages integer not null default 0 check (pages >= 0),
  file_size text not null default '0 MB',
  storage_key text,
  published_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  unique (product_id, version)
);

create index if not exists idx_product_versions_product on public.product_versions(product_id, published_at desc);

create table if not exists public.product_categories (
  product_id text not null references public.products(id) on delete cascade,
  category_id text not null references public.categories(id) on delete cascade,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (product_id, category_id)
);

-- 3. Persistent Shopping Carts (Server/User-scoped)
create table if not exists public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete cascade,
  coupon_code text references public.coupons(code) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_carts_updated_at on public.carts;
create trigger trg_carts_updated_at
  before update on public.carts
  for each row execute function public.set_updated_at();

create table if not exists public.cart_items (
  cart_id uuid not null references public.carts(id) on delete cascade,
  product_id text not null references public.products(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (cart_id, product_id)
);

-- 4. Verified Product Reviews (moderated — never fake seeded reviews)
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  title text check (title is null or char_length(title) <= 120),
  comment text not null check (char_length(comment) between 5 and 1500),
  verified_purchase boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, user_id)
);

create index if not exists idx_reviews_product_status on public.reviews(product_id, status, created_at desc);

drop trigger if exists trg_reviews_updated_at on public.reviews;
create trigger trg_reviews_updated_at
  before update on public.reviews
  for each row execute function public.set_updated_at();

-- 5. Educational Blog Categories & Posts
create table if not exists public.blog_categories (
  id text primary key,
  name text not null check (char_length(name) between 2 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9\-]+$'),
  description text not null default '',
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.blog_posts (
  id text primary key,
  slug text not null unique check (slug ~ '^[a-z0-9\-]+$'),
  category_id text references public.blog_categories(id) on delete set null,
  title text not null check (char_length(title) between 3 and 200),
  excerpt text not null default '',
  content_markdown text not null default '',
  cover_image text,
  author_name text not null default 'NEToday Editorial Team',
  seo_title text,
  meta_description text,
  tags text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_blog_posts_status_pub on public.blog_posts(status, published_at desc);

drop trigger if exists trg_blog_posts_updated_at on public.blog_posts;
create trigger trg_blog_posts_updated_at
  before update on public.blog_posts
  for each row execute function public.set_updated_at();

-- 6. SEO Metadata & HTTP 301 / 410 Redirect Manager
create table if not exists public.seo_metadata (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('product', 'category', 'blog_post', 'page')),
  entity_id text not null,
  path text not null unique,
  seo_title text check (seo_title is null or char_length(seo_title) <= 160),
  meta_description text check (meta_description is null or char_length(meta_description) <= 320),
  focus_keyword text check (focus_keyword is null or char_length(focus_keyword) <= 80),
  canonical_url text,
  robots_directive text not null default 'index, follow' check (robots_directive in ('index, follow', 'noindex, follow', 'noindex, nofollow')),
  og_image text,
  schema_type text,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (entity_type, entity_id)
);

create index if not exists idx_seo_metadata_path on public.seo_metadata(path);

drop trigger if exists trg_seo_metadata_updated_at on public.seo_metadata;
create trigger trg_seo_metadata_updated_at
  before update on public.seo_metadata
  for each row execute function public.set_updated_at();

create table if not exists public.redirects (
  id uuid primary key default gen_random_uuid(),
  source_path text not null unique check (source_path ~ '^/'),
  target_path text check (target_path is null or target_path ~ '^/'),
  redirect_type text not null default 'product' check (redirect_type in ('product', 'category', 'page', 'gone')),
  status_code integer not null default 301 check (status_code in (301, 410)),
  active boolean not null default true,
  hit_count bigint not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_redirect_target check (
    (status_code = 410 and target_path is null)
    or (status_code = 301 and target_path is not null)
  )
);

create index if not exists idx_redirects_active_source on public.redirects(active, source_path);

drop trigger if exists trg_redirects_updated_at on public.redirects;
create trigger trg_redirects_updated_at
  before update on public.redirects
  for each row execute function public.set_updated_at();

-- 7. Homepage CMS Sections & Media Library
create table if not exists public.homepage_sections (
  id text primary key,
  section_key text not null unique,
  title text not null,
  subtitle text not null default '',
  cta_label text,
  cta_href text,
  payload jsonb not null default '{}'::jsonb,
  display_order integer not null default 0,
  enabled boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_homepage_sections_updated_at on public.homepage_sections;
create trigger trg_homepage_sections_updated_at
  before update on public.homepage_sections
  for each row execute function public.set_updated_at();

create table if not exists public.media_library (
  id uuid primary key default gen_random_uuid(),
  filename text not null,
  storage_provider text not null default 'r2' check (storage_provider in ('r2', 'supabase', 'local')),
  bucket text not null,
  object_key text not null unique,
  mime_type text not null,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  visibility text not null default 'private' check (visibility in ('public', 'private')),
  alt_text text not null default '',
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 8. Support Messages Thread
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id text not null references public.support_tickets(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete set null,
  sender_role text not null check (sender_role in ('customer', 'staff', 'system')),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists idx_support_messages_ticket on public.support_messages(ticket_id, created_at asc);

-- 9. Integration Settings (NO plaintext secrets — only mode/config flags & refs)
create table if not exists public.integration_settings (
  id text primary key,
  provider text not null unique,
  enabled boolean not null default false,
  mode text not null default 'unconfigured' check (mode in ('unconfigured', 'demo', 'test', 'live')),
  public_config jsonb not null default '{}'::jsonb,
  last_checked_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- 10. Notifications, Download Tokens, Payment Webhooks & Scheduled Jobs
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 160),
  message text not null check (char_length(message) between 2 and 1000),
  category text not null default 'order' check (category in ('order', 'download', 'support', 'account', 'system')),
  action_href text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_unread on public.notifications(user_id, read_at, created_at desc);

create table if not exists public.download_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  entitlement_id text not null references public.entitlements(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_download_tokens_expires on public.download_tokens(expires_at);

create table if not exists public.payment_webhooks (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'razorpay',
  event_id text not null unique,
  event_type text not null,
  signature_valid boolean not null default false,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'received' check (status in ('received', 'processed', 'ignored', 'failed')),
  error_message text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create table if not exists public.scheduled_jobs (
  id text primary key,
  name text not null,
  cron_expression text not null,
  handler_key text not null,
  enabled boolean not null default true,
  last_run_at timestamptz,
  last_status text not null default 'idle' check (last_status in ('idle', 'running', 'succeeded', 'failed')),
  last_error text,
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- ROW-LEVEL SECURITY (ENABLED ON EVERY NEW TABLE)
-- ============================================================================
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.product_images enable row level security;
alter table public.product_versions enable row level security;
alter table public.product_categories enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.reviews enable row level security;
alter table public.blog_categories enable row level security;
alter table public.blog_posts enable row level security;
alter table public.seo_metadata enable row level security;
alter table public.redirects enable row level security;
alter table public.homepage_sections enable row level security;
alter table public.media_library enable row level security;
alter table public.support_messages enable row level security;
alter table public.integration_settings enable row level security;
alter table public.notifications enable row level security;
alter table public.download_tokens enable row level security;
alter table public.payment_webhooks enable row level security;
alter table public.scheduled_jobs enable row level security;

-- RBAC reference tables (staff read; super_admin write)
drop policy if exists "roles_staff_read" on public.roles;
create policy "roles_staff_read" on public.roles
  for select using (public.is_staff());
drop policy if exists "roles_super_write" on public.roles;
create policy "roles_super_write" on public.roles
  for all using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "permissions_staff_read" on public.permissions;
create policy "permissions_staff_read" on public.permissions
  for select using (public.is_staff());
drop policy if exists "permissions_super_write" on public.permissions;
create policy "permissions_super_write" on public.permissions
  for all using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "role_permissions_staff_read" on public.role_permissions;
create policy "role_permissions_staff_read" on public.role_permissions
  for select using (public.is_staff());
drop policy if exists "role_permissions_super_write" on public.role_permissions;
create policy "role_permissions_super_write" on public.role_permissions
  for all using (public.is_super_admin()) with check (public.is_super_admin());

-- Product gallery, versions & categories (public read for published products)
drop policy if exists "product_images_public_read" on public.product_images;
create policy "product_images_public_read" on public.product_images
  for select using (
    exists (
      select 1 from public.products p
      where p.id = product_id and (p.status = 'published' or public.is_staff())
    )
  );
drop policy if exists "product_images_staff_write" on public.product_images;
create policy "product_images_staff_write" on public.product_images
  for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists "product_versions_public_read" on public.product_versions;
create policy "product_versions_public_read" on public.product_versions
  for select using (
    exists (
      select 1 from public.products p
      where p.id = product_id and (p.status = 'published' or public.is_staff())
    )
  );
drop policy if exists "product_versions_staff_write" on public.product_versions;
create policy "product_versions_staff_write" on public.product_versions
  for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists "product_categories_public_read" on public.product_categories;
create policy "product_categories_public_read" on public.product_categories
  for select using (true);
drop policy if exists "product_categories_staff_write" on public.product_categories;
create policy "product_categories_staff_write" on public.product_categories
  for all using (public.is_staff()) with check (public.is_staff());

-- Carts (strictly owner-isolated)
drop policy if exists "carts_owner_all" on public.carts;
create policy "carts_owner_all" on public.carts
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "cart_items_owner_all" on public.cart_items;
create policy "cart_items_owner_all" on public.cart_items
  for all using (
    exists (
      select 1 from public.carts c
      where c.id = cart_id and c.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.carts c
      where c.id = cart_id and c.user_id = auth.uid()
    )
  );

-- Reviews (public read only approved; users submit own; staff moderate)
drop policy if exists "reviews_public_approved" on public.reviews;
create policy "reviews_public_approved" on public.reviews
  for select using (status = 'approved' or user_id = auth.uid() or public.is_staff());
drop policy if exists "reviews_insert_own" on public.reviews;
create policy "reviews_insert_own" on public.reviews
  for insert with check (user_id = auth.uid() and status = 'pending');
drop policy if exists "reviews_staff_moderate" on public.reviews;
create policy "reviews_staff_moderate" on public.reviews
  for update using (public.is_staff()) with check (public.is_staff());

-- Blog (public read published; staff manage)
drop policy if exists "blog_categories_public_read" on public.blog_categories;
create policy "blog_categories_public_read" on public.blog_categories
  for select using (true);
drop policy if exists "blog_categories_staff_write" on public.blog_categories;
create policy "blog_categories_staff_write" on public.blog_categories
  for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists "blog_posts_public_read" on public.blog_posts;
create policy "blog_posts_public_read" on public.blog_posts
  for select using (status = 'published' or public.is_staff());
drop policy if exists "blog_posts_staff_write" on public.blog_posts;
create policy "blog_posts_staff_write" on public.blog_posts
  for all using (public.is_staff()) with check (public.is_staff());

-- SEO Metadata, Redirects & Homepage Sections (public read active; staff manage)
drop policy if exists "seo_metadata_public_read" on public.seo_metadata;
create policy "seo_metadata_public_read" on public.seo_metadata
  for select using (true);
drop policy if exists "seo_metadata_staff_write" on public.seo_metadata;
create policy "seo_metadata_staff_write" on public.seo_metadata
  for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists "redirects_public_read" on public.redirects;
create policy "redirects_public_read" on public.redirects
  for select using (active = true or public.is_staff());
drop policy if exists "redirects_staff_write" on public.redirects;
create policy "redirects_staff_write" on public.redirects
  for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists "homepage_sections_public_read" on public.homepage_sections;
create policy "homepage_sections_public_read" on public.homepage_sections
  for select using (enabled = true or public.is_staff());
drop policy if exists "homepage_sections_staff_write" on public.homepage_sections;
create policy "homepage_sections_staff_write" on public.homepage_sections
  for all using (public.is_staff()) with check (public.is_staff());

-- Media Library (public items readable; private items staff only)
drop policy if exists "media_library_read" on public.media_library;
create policy "media_library_read" on public.media_library
  for select using (visibility = 'public' or public.is_staff());
drop policy if exists "media_library_staff_write" on public.media_library;
create policy "media_library_staff_write" on public.media_library
  for all using (public.is_staff()) with check (public.is_staff());

-- Support Messages (ticket owner or staff)
drop policy if exists "support_messages_select_own_or_staff" on public.support_messages;
create policy "support_messages_select_own_or_staff" on public.support_messages
  for select using (
    exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id and (t.user_id = auth.uid() or public.is_staff())
    )
  );
drop policy if exists "support_messages_insert_own_or_staff" on public.support_messages;
create policy "support_messages_insert_own_or_staff" on public.support_messages
  for insert with check (
    exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id and (
        (t.user_id = auth.uid() and sender_role = 'customer')
        or public.is_staff()
      )
    )
  );

-- Integration Settings (super_admin only — contains no raw secrets)
drop policy if exists "integration_settings_super_all" on public.integration_settings;
create policy "integration_settings_super_all" on public.integration_settings
  for all using (public.is_super_admin()) with check (public.is_super_admin());

-- Notifications (strictly owner-isolated)
drop policy if exists "notifications_owner_read" on public.notifications;
create policy "notifications_owner_read" on public.notifications
  for select using (user_id = auth.uid());
drop policy if exists "notifications_owner_update" on public.notifications;
create policy "notifications_owner_update" on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Download Tokens, Payment Webhooks & Scheduled Jobs (service-role / super_admin only)
drop policy if exists "download_tokens_super_read" on public.download_tokens;
create policy "download_tokens_super_read" on public.download_tokens
  for select using (public.is_super_admin());

drop policy if exists "payment_webhooks_super_read" on public.payment_webhooks;
create policy "payment_webhooks_super_read" on public.payment_webhooks
  for select using (public.is_super_admin());

drop policy if exists "scheduled_jobs_super_all" on public.scheduled_jobs;
create policy "scheduled_jobs_super_all" on public.scheduled_jobs
  for all using (public.is_super_admin()) with check (public.is_super_admin());
