-- ============================================================================
-- NEToday Digital Store — Performance Indexes (Mobile-First Optimization)
-- Supports fast paginated catalog listing, category/flag filters, and search
-- ============================================================================

-- Fast partial covering index for published catalog ordered by recency
create index if not exists idx_products_published_created
  on public.products (created_at desc)
  where status = 'published';

-- Fast partial index for category-filtered published listings
create index if not exists idx_products_published_category_created
  on public.products (category_id, created_at desc)
  where status = 'published';

-- Fast partial indexes for homepage shelves (featured, bestseller, bundle, free)
create index if not exists idx_products_published_featured
  on public.products (featured, bestseller)
  where status = 'published';

create index if not exists idx_products_published_free_bundle
  on public.products (is_free, is_bundle)
  where status = 'published';

-- Fast case-insensitive title search (uses pg_trgm if enabled on Supabase)
create extension if not exists pg_trgm;
create index if not exists idx_products_title_trgm
  on public.products using gin (title gin_trgm_ops)
  where status = 'published';

-- Fast lookup for customer download logs by entitlement
create index if not exists idx_download_logs_entitlement
  on public.download_logs (entitlement_id, downloaded_at desc);

-- Fast active coupon lookup
create index if not exists idx_coupons_active_expiry
  on public.coupons (active, expires_at)
  where active = true;
