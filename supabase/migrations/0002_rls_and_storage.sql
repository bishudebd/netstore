-- ============================================================================
-- NEToday Digital Store — Row-Level Security (RLS) & Private Storage Policies
-- ============================================================================

-- Helper functions for clean RBAC checks
create or replace function public.has_role(target_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role = any(target_roles)
  );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role(array['super_admin']::public.app_role[]);
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role(array[
    'super_admin',
    'admin',
    'product_editor',
    'content_reviewer',
    'marketing_manager',
    'customer_support',
    'finance_manager'
  ]::public.app_role[]);
$$;

-- Enable RLS on EVERY table
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.digital_files enable row level security;
alter table public.coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.entitlements enable row level security;
alter table public.download_logs enable row level security;
alter table public.refunds enable row level security;
alter table public.wishlists enable row level security;
alter table public.support_tickets enable row level security;
alter table public.email_templates enable row level security;
alter table public.email_logs enable row level security;
alter table public.automation_jobs enable row level security;
alter table public.automation_logs enable row level security;
alter table public.ai_generation_jobs enable row level security;
alter table public.product_review_queue enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.audit_logs enable row level security;
alter table public.public_settings enable row level security;
alter table public.website_settings enable row level security;

-- Profiles (PII strictly owner + staff)
create policy "profiles_select_own_or_staff" on public.profiles
  for select using (id = auth.uid() or public.is_staff());
create policy "profiles_insert_own" on public.profiles
  for insert with check (id = auth.uid());
create policy "profiles_update_own" on public.profiles
  for update using (id = auth.uid() or public.is_super_admin())
  with check (id = auth.uid() or public.is_super_admin());

-- User Roles (RBAC source of truth — writable ONLY by Super Admin)
create policy "user_roles_select_own_or_super" on public.user_roles
  for select using (user_id = auth.uid() or public.is_super_admin());
create policy "user_roles_manage_super_only" on public.user_roles
  for all using (public.is_super_admin())
  with check (public.is_super_admin());

-- Categories & Products (Public read for published/active; staff manage)
create policy "categories_public_read" on public.categories
  for select using (status = 'active' or public.is_staff());
create policy "categories_staff_write" on public.categories
  for all using (public.is_staff())
  with check (public.is_staff());

create policy "products_public_read" on public.products
  for select using (status = 'published' or public.is_staff());
create policy "products_staff_write" on public.products
  for all using (public.is_staff())
  with check (public.is_staff());

-- Digital files metadata (strictly staff/service-role — NO customer direct read!)
create policy "digital_files_staff_only" on public.digital_files
  for all using (public.has_role(array['super_admin', 'admin', 'product_editor']::public.app_role[]))
  with check (public.has_role(array['super_admin', 'admin', 'product_editor']::public.app_role[]));

-- Orders & Order Items (Customers read ONLY their own; writes happen via Worker service-role)
create policy "orders_select_own_or_staff" on public.orders
  for select using (user_id = auth.uid() or public.is_staff());

create policy "order_items_select_own_or_staff" on public.order_items
  for select using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.user_id = auth.uid() or public.is_staff())
    )
  );

-- Payments & Webhooks (Admin/Finance read only; Worker service-role writes)
create policy "payments_staff_read" on public.payments
  for select using (public.has_role(array['super_admin', 'admin', 'finance_manager']::public.app_role[]));
create policy "payment_events_super_read" on public.payment_events
  for select using (public.is_super_admin());

-- Entitlements & Download Logs (Owner or staff read; Worker service-role writes)
create policy "entitlements_select_own_or_staff" on public.entitlements
  for select using (user_id = auth.uid() or public.is_staff());
create policy "download_logs_select_own_or_staff" on public.download_logs
  for select using (user_id = auth.uid() or public.is_staff());

-- Coupons, Refunds
create policy "coupons_staff_all" on public.coupons
  for all using (public.is_staff()) with check (public.is_staff());
create policy "coupon_redemptions_staff_read" on public.coupon_redemptions
  for select using (public.is_staff());
create policy "refunds_finance_read" on public.refunds
  for select using (public.has_role(array['super_admin', 'admin', 'finance_manager']::public.app_role[]));

-- Wishlists (Strictly owner-isolated)
create policy "wishlists_owner_all" on public.wishlists
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Support Tickets
create policy "tickets_select_own_or_staff" on public.support_tickets
  for select using (user_id = auth.uid() or public.is_staff());
create policy "tickets_insert_own" on public.support_tickets
  for insert with check (user_id = auth.uid());
create policy "tickets_staff_update" on public.support_tickets
  for update using (public.is_staff()) with check (public.is_staff());

-- Admin Ops & Settings
create policy "email_templates_staff_all" on public.email_templates
  for all using (public.is_staff()) with check (public.is_staff());
create policy "email_logs_staff_read" on public.email_logs
  for select using (public.is_staff());
create policy "automation_jobs_super_all" on public.automation_jobs
  for all using (public.is_super_admin()) with check (public.is_super_admin());
create policy "automation_logs_staff_read" on public.automation_logs
  for select using (public.is_staff());
create policy "ai_jobs_staff_all" on public.ai_generation_jobs
  for all using (public.is_staff()) with check (public.is_staff());
create policy "review_queue_staff_all" on public.product_review_queue
  for all using (public.is_staff()) with check (public.is_staff());
create policy "newsletter_insert_public" on public.newsletter_subscribers
  for insert with check (consented = true);
create policy "newsletter_staff_read" on public.newsletter_subscribers
  for select using (public.is_staff());
create policy "audit_logs_super_read" on public.audit_logs
  for select using (public.is_super_admin());
create policy "public_settings_read_all" on public.public_settings
  for select using (true);
create policy "public_settings_super_write" on public.public_settings
  for all using (public.is_super_admin()) with check (public.is_super_admin());
create policy "website_settings_super_all" on public.website_settings
  for all using (public.is_super_admin()) with check (public.is_super_admin());

-- ============================================================================
-- SUPABASE PRIVATE STORAGE BUCKETS
-- paid-pdfs: Strictly PRIVATE (public = false). Signed URLs minted by Worker.
-- sample-previews: Public preview samples only (no paid content).
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('paid-pdfs', 'paid-pdfs', false, 52428800, array['application/pdf']),
  ('sample-previews', 'sample-previews', true, 15728640, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Block anonymous/customer direct reads on paid-pdfs; allow authenticated staff direct uploads
create policy "paid_pdfs_staff_upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'paid-pdfs' and
    public.has_role(array['super_admin', 'admin', 'product_editor']::public.app_role[])
  );

create policy "paid_pdfs_staff_manage" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'paid-pdfs' and
    public.has_role(array['super_admin', 'admin']::public.app_role[])
  );

create policy "sample_previews_public_read" on storage.objects
  for select using (bucket_id = 'sample-previews');

create policy "sample_previews_staff_upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'sample-previews' and
    public.is_staff()
  );

-- ============================================================================
-- BOOTSTRAP FIRST SUPER ADMIN (run manually after first signup in Supabase Auth)
-- Replace email if needed, then execute once inside Supabase SQL Editor:
--
--   insert into public.user_roles (user_id, role)
--   select id, 'super_admin'::public.app_role
--   from auth.users
--   where email = 'bishudeb@netoday.in'
--   on conflict (user_id) do update set role = 'super_admin';
-- ============================================================================
