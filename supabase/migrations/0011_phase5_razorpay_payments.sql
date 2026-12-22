-- ==============================================================================
-- NETDigital / NEToday Digital Store — Migration 0011 (Phase 5)
-- Razorpay Payments, Orders, Coupons, Invoices, Refunds, Webhooks & Fulfillment
-- Strictly additive: reuses existing orders, order_items, payments, coupons,
-- refunds, payment_webhooks, and product_entitlements without resetting data.
-- ==============================================================================

-- 1. Additive columns on existing orders table
alter table public.orders
  add column if not exists idempotency_key text,
  add column if not exists fulfillment_status text not null default 'pending'
    check (fulfillment_status in ('pending', 'processing', 'fulfilled', 'failed', 'revoked')),
  add column if not exists guest_recovery_token_hash text,
  add column if not exists refunded_paise integer not null default 0 check (refunded_paise >= 0),
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists billing_gstin text,
  add column if not exists payment_mode text not null default 'test'
    check (payment_mode in ('demo', 'test', 'live'));

create unique index if not exists idx_orders_idempotency_key
  on public.orders (idempotency_key) where idempotency_key is not null;
create index if not exists idx_orders_fulfillment on public.orders (fulfillment_status, created_at desc);

-- 2. Additive columns on existing coupons table
alter table public.coupons
  add column if not exists max_discount_paise integer check (max_discount_paise is null or max_discount_paise >= 0),
  add column if not exists per_customer_limit integer not null default 1 check (per_customer_limit >= 1),
  add column if not exists eligible_product_ids text[] not null default '{}',
  add column if not exists eligible_category_ids text[] not null default '{}',
  add column if not exists starts_at timestamptz;

-- 3. Payment Attempts (tracks every checkout attempt cleanly)
create table if not exists public.payment_attempts (
  id text primary key,
  order_id text not null references public.orders(id) on delete restrict,
  razorpay_order_id text,
  razorpay_payment_id text,
  amount_paise integer not null check (amount_paise >= 0),
  currency text not null default 'INR',
  status text not null check (status in ('created', 'authorized', 'captured', 'failed', 'cancelled')),
  method text,
  failure_reason text,
  mode text not null default 'test' check (mode in ('demo', 'test', 'live')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payment_attempts_order on public.payment_attempts (order_id, created_at desc);
create unique index if not exists idx_payment_attempts_rzp_pid
  on public.payment_attempts (razorpay_payment_id) where razorpay_payment_id is not null;

alter table public.payment_attempts enable row level security;
drop policy if exists "staff_read_payment_attempts" on public.payment_attempts;
create policy "staff_read_payment_attempts" on public.payment_attempts
  for select using (
    exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin', 'admin'))
  );

-- 4. Payment Events (append-only lifecycle audit log)
create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  order_id text references public.orders(id) on delete restrict,
  payment_id text,
  event_type text not null,
  status text not null,
  actor_email text not null default 'system',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_payment_events_order on public.payment_events (order_id, created_at desc);
alter table public.payment_events enable row level security;
drop policy if exists "staff_read_payment_events" on public.payment_events;
create policy "staff_read_payment_events" on public.payment_events
  for select using (
    exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin', 'admin'))
  );

-- 5. Webhook Events (strict replay / duplicate protection)
create table if not exists public.webhook_events (
  id text primary key,
  provider text not null default 'razorpay',
  event_id text not null unique,
  event_type text not null,
  razorpay_order_id text,
  razorpay_payment_id text,
  signature_valid boolean not null default false,
  processing_status text not null check (processing_status in ('processed', 'duplicate', 'ignored', 'failed')),
  error_message text,
  payload_summary jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists idx_webhook_events_type on public.webhook_events (event_type, received_at desc);
alter table public.webhook_events enable row level security;
drop policy if exists "super_admin_read_webhook_events" on public.webhook_events;
create policy "super_admin_read_webhook_events" on public.webhook_events
  for select using (
    exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role = 'super_admin')
  );

-- 6. Coupon Redemptions (idempotent per order + enforces per-customer limits)
create table if not exists public.coupon_redemptions (
  id text primary key,
  coupon_code text not null,
  order_id text not null references public.orders(id) on delete restrict,
  user_id text not null,
  user_email text not null,
  discount_paise integer not null check (discount_paise >= 0),
  redeemed_at timestamptz not null default now(),
  unique (coupon_code, order_id)
);

create index if not exists idx_coupon_redemptions_user on public.coupon_redemptions (coupon_code, user_email);
alter table public.coupon_redemptions enable row level security;
drop policy if exists "staff_read_coupon_redemptions" on public.coupon_redemptions;
create policy "staff_read_coupon_redemptions" on public.coupon_redemptions
  for select using (
    exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin', 'admin'))
  );

-- 7. Invoices / Receipts (GST fields remain null unless valid merchant details are configured)
create table if not exists public.invoices (
  id text primary key,
  invoice_number text not null unique,
  order_id text not null unique references public.orders(id) on delete restrict,
  user_id text not null,
  customer_name text not null,
  customer_email text not null,
  customer_phone text,
  merchant_name text not null default 'NETDigital (BorokFy Technologies)',
  merchant_gstin text,
  subtotal_paise integer not null check (subtotal_paise >= 0),
  discount_paise integer not null default 0 check (discount_paise >= 0),
  tax_paise integer not null default 0 check (tax_paise >= 0),
  total_paise integer not null check (total_paise >= 0),
  currency text not null default 'INR',
  payment_reference text,
  line_items jsonb not null default '[]'::jsonb,
  status text not null default 'issued' check (status in ('issued', 'refunded', 'partially_refunded')),
  issued_at timestamptz not null default now()
);

create index if not exists idx_invoices_user on public.invoices (user_id, issued_at desc);
alter table public.invoices enable row level security;
drop policy if exists "owner_read_invoices" on public.invoices;
create policy "owner_read_invoices" on public.invoices
  for select using (
    user_id = auth.uid()::text
    or exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin', 'admin'))
  );

-- 8. Additive columns on existing refunds table (preserve records — never delete!)
alter table public.refunds
  add column if not exists razorpay_refund_id text,
  add column if not exists refund_reason text not null default '',
  add column if not exists initiated_by_email text not null default '',
  add column if not exists revoke_access boolean not null default true,
  add column if not exists mode text not null default 'test';

create unique index if not exists idx_refunds_rzp_id
  on public.refunds (razorpay_refund_id) where razorpay_refund_id is not null;

-- 9. Fulfillment Jobs (recoverable retry queue if payment succeeds but delivery fails)
create table if not exists public.fulfillment_jobs (
  id text primary key,
  order_id text not null references public.orders(id) on delete restrict,
  job_type text not null check (job_type in ('grant_pdf', 'grant_exam', 'issue_invoice', 'send_email')),
  status text not null default 'pending' check (status in ('pending', 'completed', 'failed')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_fulfillment_jobs_status on public.fulfillment_jobs (status, created_at asc);
alter table public.fulfillment_jobs enable row level security;
drop policy if exists "staff_read_fulfillment_jobs" on public.fulfillment_jobs;
create policy "staff_read_fulfillment_jobs" on public.fulfillment_jobs
  for select using (
    exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role in ('super_admin', 'admin'))
  );

-- 10. Financial Audit Logs (append-only, immutable via ordinary admin controls)
create table if not exists public.financial_audit_logs (
  id uuid primary key default gen_random_uuid(),
  order_id text,
  actor_email text not null,
  action text not null,
  reason text not null default '',
  amount_paise integer,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_fin_audit_order on public.financial_audit_logs (order_id, created_at desc);
alter table public.financial_audit_logs enable row level security;
drop policy if exists "super_admin_read_fin_audit" on public.financial_audit_logs;
create policy "super_admin_read_fin_audit" on public.financial_audit_logs
  for select using (
    exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role = 'super_admin')
  );
