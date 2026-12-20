-- ============================================================================
-- NEToday Digital Store — Supabase PostgreSQL Initial Schema
-- Managed by BorokFy Technologies (https://store.netoday.in)
-- Currency: Integer paise (INR 1 = 100 paise)
-- Time zone: Asia/Kolkata (timestamps stored in UTC TIMESTAMPTZ)
-- ============================================================================

create extension if not exists "pgcrypto";

-- Generic updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Roles enum & profiles
do $$ begin
  create type public.app_role as enum (
    'super_admin',
    'admin',
    'product_editor',
    'content_reviewer',
    'marketing_manager',
    'customer_support',
    'finance_manager',
    'customer'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.product_status as enum (
    'draft',
    'under_review',
    'approved',
    'published',
    'archived'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum (
    'pending',
    'authorized',
    'captured',
    'failed',
    'cancelled',
    'refunded',
    'partially_refunded',
    'disputed'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 120),
  email text not null unique check (char_length(email) between 3 and 160),
  phone text check (phone is null or char_length(phone) <= 32),
  state text check (state is null or char_length(state) <= 80),
  marketing_consent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role public.app_role not null default 'customer',
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_user_roles_updated_at
  before update on public.user_roles
  for each row execute function public.set_updated_at();

-- 2. Categories & Products (no private storage paths exposed in public products)
create table if not exists public.categories (
  id text primary key,
  name text not null check (char_length(name) between 1 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9\-]+$'),
  description text not null default '',
  display_order integer not null default 0,
  status text not null default 'active' check (status in ('active', 'disabled', 'archived')),
  parent_id text references public.categories(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id text primary key,
  title text not null check (char_length(title) between 2 and 180),
  slug text not null unique check (slug ~ '^[a-z0-9\-]+$'),
  category_id text not null references public.categories(id) on delete restrict,
  subcategory text,
  short_description text not null default '',
  full_description text not null default '',
  regular_price_paise bigint not null check (regular_price_paise >= 0),
  discounted_price_paise bigint not null check (discounted_price_paise >= 0),
  cover_image text,
  cover_theme text default 'royal',
  file_format text not null default 'PDF (A4)',
  file_size text not null default '0 MB',
  pages integer not null default 0 check (pages >= 0),
  language text not null default 'English',
  author text not null default 'NEToday Editorial Team',
  version text not null default '1.0',
  tags text[] not null default '{}',
  seo_title text,
  meta_description text,
  download_limit integer not null default 5 check (download_limit between 1 and 100),
  access_duration_days integer not null default 365 check (access_duration_days >= 1),
  featured boolean not null default false,
  bestseller boolean not null default false,
  is_bundle boolean not null default false,
  is_free boolean not null default false,
  status public.product_status not null default 'draft',
  table_of_contents jsonb not null default '[]'::jsonb,
  sample_preview_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_discounted_lte_regular check (discounted_price_paise <= regular_price_paise or is_free = true)
);

create index if not exists idx_products_status_cat on public.products(status, category_id);
create index if not exists idx_products_slug on public.products(slug);

create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- 3. Private digital file storage pointers (STRICTLY server/service-role only)
create table if not exists public.digital_files (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  version text not null default '1.0',
  storage_bucket text not null default 'paid-pdfs',
  storage_path text not null unique,
  mime_type text not null default 'application/pdf',
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  sha256_checksum text,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 4. Coupons & Redemptions
create table if not exists public.coupons (
  code text primary key check (code ~ '^[A-Z0-9_\-]+$' and char_length(code) <= 40),
  type text not null check (type in ('percentage', 'fixed')),
  value bigint not null check (value > 0),
  min_order_paise bigint not null default 0 check (min_order_paise >= 0),
  max_uses integer not null default 100 check (max_uses >= 1),
  used_count integer not null default 0 check (used_count >= 0),
  per_customer_limit integer not null default 1 check (per_customer_limit >= 1),
  first_order_only boolean not null default false,
  expires_at date not null,
  active boolean not null default true,
  description text not null default '',
  created_at timestamptz not null default now()
);

-- 5. Orders, Order Items, Payments & Idempotent Webhook Events
create table if not exists public.orders (
  id text primary key,
  invoice_number text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  customer_name text not null,
  customer_email text not null,
  customer_phone text,
  customer_state text,
  coupon_code text references public.coupons(code) on delete set null,
  subtotal_paise bigint not null check (subtotal_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  tax_paise bigint not null default 0 check (tax_paise >= 0),
  total_paise bigint not null check (total_paise >= 0),
  currency text not null default 'INR' check (currency = 'INR'),
  payment_status public.payment_status not null default 'pending',
  payment_method text,
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  mode text not null default 'test' check (mode in ('demo', 'test', 'live')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_user on public.orders(user_id, created_at desc);
create index if not exists idx_orders_status on public.orders(payment_status, created_at desc);

create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references public.orders(id) on delete cascade,
  product_id text not null references public.products(id) on delete restrict,
  title text not null,
  price_paise bigint not null check (price_paise >= 0),
  file_format text,
  version text not null default '1.0'
);

create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_code text not null references public.coupons(code) on delete cascade,
  order_id text not null unique references public.orders(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  discount_paise bigint not null check (discount_paise >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references public.orders(id) on delete cascade,
  razorpay_order_id text not null,
  razorpay_payment_id text not null unique,
  amount_paise bigint not null check (amount_paise >= 0),
  currency text not null default 'INR' check (currency = 'INR'),
  fee_paise bigint not null default 0,
  status public.payment_status not null,
  raw_method text,
  captured_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.payment_events (
  event_id text primary key,
  event_type text not null,
  razorpay_order_id text,
  razorpay_payment_id text,
  payload jsonb not null,
  processed boolean not null default false,
  processed_at timestamptz,
  created_at timestamptz not null default now()
);

-- 6. Entitlements & Download Logs
create table if not exists public.entitlements (
  id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  user_email text not null,
  order_id text not null references public.orders(id) on delete cascade,
  product_id text not null references public.products(id) on delete restrict,
  version text not null default '1.0',
  downloads_used integer not null default 0 check (downloads_used >= 0),
  download_limit integer not null default 5 check (download_limit >= 1),
  expires_at timestamptz not null,
  revoked boolean not null default false,
  revoke_reason text,
  created_at timestamptz not null default now(),
  unique (order_id, product_id)
);

create index if not exists idx_entitlements_user on public.entitlements(user_id, revoked);

create table if not exists public.download_logs (
  id uuid primary key default gen_random_uuid(),
  entitlement_id text not null references public.entitlements(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  order_id text not null,
  product_id text not null,
  watermark_ref text not null,
  token_ttl_minutes integer not null default 8,
  downloaded_at timestamptz not null default now()
);

-- 7. Refunds, Wishlists, Support Tickets
create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references public.orders(id) on delete cascade,
  razorpay_refund_id text unique,
  amount_paise bigint not null check (amount_paise >= 0),
  reason text not null,
  processed_by uuid references auth.users(id) on delete set null,
  status text not null default 'processed',
  created_at timestamptz not null default now()
);

create table if not exists public.wishlists (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table if not exists public.support_tickets (
  id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  user_email text not null,
  order_id text references public.orders(id) on delete set null,
  category text not null check (category in (
    'payment_issue', 'download_issue', 'product_error', 'refund_request', 'account_issue', 'general_enquiry'
  )),
  subject text not null check (char_length(subject) between 3 and 180),
  message text not null check (char_length(message) between 5 and 2000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'escalated')),
  response text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 8. Email Automation, Jobs, AI Review Queue, Audit Logs & Settings
create table if not exists public.email_templates (
  id text primary key,
  event text not null unique,
  name text not null,
  subject text not null,
  body text not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.email_logs (
  id uuid primary key default gen_random_uuid(),
  event text not null,
  recipient text not null,
  subject text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'simulated')),
  retries integer not null default 0,
  last_error text,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists idx_email_logs_queued on public.email_logs(status, retries) where status in ('queued', 'failed');

create table if not exists public.automation_jobs (
  id text primary key,
  module text not null,
  name text not null,
  description text not null default '',
  trigger_spec text not null,
  enabled boolean not null default true,
  last_run_at timestamptz,
  last_status text not null default 'idle',
  retry_count integer not null default 0,
  quota_used integer not null default 0,
  quota_limit integer not null default 100
);

create table if not exists public.automation_logs (
  id uuid primary key default gen_random_uuid(),
  job_id text not null references public.automation_jobs(id) on delete cascade,
  status text not null,
  summary text,
  details jsonb not null default '{}'::jsonb,
  executed_at timestamptz not null default now()
);

create table if not exists public.ai_generation_jobs (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid references auth.users(id) on delete set null,
  content_type text not null,
  topic text not null,
  language text not null default 'English',
  model text not null default 'gemini-helium',
  status text not null default 'completed',
  duplicate_warnings integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.product_review_queue (
  id uuid primary key default gen_random_uuid(),
  product_title text not null,
  content_type text not null,
  draft_content text not null,
  duplicate_warnings integer not null default 0,
  source_note text,
  status text not null default 'under_review' check (status in ('under_review', 'approved', 'changes_requested')),
  reviewer_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.newsletter_subscribers (
  email text primary key,
  consented boolean not null default false,
  unsubscribed boolean not null default false,
  subscribed_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  actor_role text,
  action text not null,
  target text not null,
  details text,
  created_at timestamptz not null default now()
);

create table if not exists public.public_settings (
  id text primary key default 'default',
  store_name text not null default 'NEToday Digital Store',
  tagline text not null default 'Your Success Starts Here.',
  announcement text not null default '',
  announcement_visible boolean not null default true,
  support_email text not null default 'support@netoday.in',
  gst_enabled boolean not null default false,
  gst_rate_percent integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.website_settings (
  id text primary key default 'default',
  maintenance_mode boolean not null default false,
  default_download_limit integer not null default 5,
  signed_url_ttl_minutes integer not null default 8,
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- ATOMIC TRANSACTIONAL RPCs
-- ============================================================================

-- Atomic payment confirmation + entitlement grant + email queue (idempotent!)
create or replace function public.confirm_captured_payment(
  p_order_id text,
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_amount_paise bigint,
  p_currency text,
  p_method text default 'razorpay'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_duration_days integer;
  v_download_limit integer;
begin
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;

  -- Idempotency: already captured
  if v_order.payment_status = 'captured' then
    return jsonb_build_object('ok', true, 'duplicate', true, 'order_id', v_order.id);
  end if;

  -- Strict currency & amount verification
  if p_currency <> 'INR' or p_amount_paise <> v_order.total_paise then
    return jsonb_build_object('ok', false, 'error', 'amount_or_currency_mismatch');
  end if;

  if v_order.razorpay_order_id is not null and v_order.razorpay_order_id <> p_razorpay_order_id then
    return jsonb_build_object('ok', false, 'error', 'razorpay_order_id_mismatch');
  end if;

  update public.orders
  set
    payment_status = 'captured',
    razorpay_payment_id = p_razorpay_payment_id,
    payment_method = coalesce(p_method, payment_method),
    updated_at = now()
  where id = v_order.id;

  insert into public.payments (
    order_id, razorpay_order_id, razorpay_payment_id, amount_paise, currency, status, raw_method, captured_at
  ) values (
    v_order.id, p_razorpay_order_id, p_razorpay_payment_id, p_amount_paise, p_currency, 'captured', p_method, now()
  )
  on conflict (razorpay_payment_id) do nothing;

  -- Increment coupon redemption atomically once
  if v_order.coupon_code is not null then
    insert into public.coupon_redemptions (coupon_code, order_id, user_id, discount_paise)
    values (v_order.coupon_code, v_order.id, v_order.user_id, v_order.discount_paise)
    on conflict (order_id) do nothing;

    update public.coupons
    set used_count = used_count + 1
    where code = v_order.coupon_code;
  end if;

  -- Create download entitlements for every purchased item
  for v_item in
    select oi.product_id, oi.version
    from public.order_items oi
    where oi.order_id = v_order.id
  loop
    select access_duration_days, download_limit
      into v_duration_days, v_download_limit
    from public.products
    where id = v_item.product_id;

    insert into public.entitlements (
      id, user_id, user_email, order_id, product_id, version, downloads_used, download_limit, expires_at
    ) values (
      'ent-' || v_order.id || '-' || v_item.product_id,
      v_order.user_id,
      v_order.customer_email,
      v_order.id,
      v_item.product_id,
      v_item.version,
      0,
      coalesce(v_download_limit, 5),
      now() + (coalesce(v_duration_days, 365) || ' days')::interval
    )
    on conflict (order_id, product_id) do nothing;
  end loop;

  -- Queue confirmation email idempotently (no private PDF attached)
  insert into public.email_logs (
    event, recipient, subject, payload, status, idempotency_key
  ) values (
    'order_confirmation',
    v_order.customer_email,
    'Order ' || v_order.id || ' Confirmed — NEToday Digital Store',
    jsonb_build_object('order_id', v_order.id, 'total_paise', v_order.total_paise),
    'queued',
    'order-confirm:' || v_order.id
  )
  on conflict (idempotency_key) do nothing;

  return jsonb_build_object('ok', true, 'duplicate', false, 'order_id', v_order.id);
end;
$$;

-- Atomic download counter consumption & ownership check
create or replace function public.consume_download_entitlement(
  p_entitlement_id text,
  p_user_id uuid,
  p_watermark_ref text,
  p_ttl_minutes integer default 8
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ent public.entitlements%rowtype;
  v_file public.digital_files%rowtype;
begin
  select * into v_ent
  from public.entitlements
  where id = p_entitlement_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'entitlement_not_found');
  end if;

  if v_ent.user_id is null or v_ent.user_id <> p_user_id then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  if v_ent.revoked then
    return jsonb_build_object('ok', false, 'error', 'access_revoked');
  end if;

  if v_ent.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'access_expired');
  end if;

  if v_ent.downloads_used >= v_ent.download_limit then
    return jsonb_build_object('ok', false, 'error', 'download_limit_reached');
  end if;

  select * into v_file
  from public.digital_files
  where product_id = v_ent.product_id
  order by created_at desc
  limit 1;

  update public.entitlements
  set downloads_used = downloads_used + 1
  where id = v_ent.id;

  insert into public.download_logs (
    entitlement_id, user_id, order_id, product_id, watermark_ref, token_ttl_minutes
  ) values (
    v_ent.id, p_user_id, v_ent.order_id, v_ent.product_id, p_watermark_ref, p_ttl_minutes
  );

  return jsonb_build_object(
    'ok', true,
    'storage_bucket', coalesce(v_file.storage_bucket, 'paid-pdfs'),
    'storage_path', v_file.storage_path,
    'product_id', v_ent.product_id,
    'order_id', v_ent.order_id,
    'downloads_used', v_ent.downloads_used + 1,
    'download_limit', v_ent.download_limit
  );
end;
$$;
