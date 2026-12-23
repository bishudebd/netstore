-- Worker-only staff directory and category permission matrix.
-- No direct anonymous or authenticated access; verified owner is checked by the Worker.
begin;
create table if not exists public.store_staff_members (
  email text primary key check (email = lower(email) and char_length(email) between 3 and 160),
  display_name text not null check (char_length(display_name) between 1 and 120),
  role text not null check (role in ('admin','product_editor','content_reviewer','marketing_manager','customer_support','finance_manager')),
  status text not null default 'active' check (status in ('active','disabled')),
  firebase_uid text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.store_staff_permissions (
  id text primary key check (id = 'default'),
  matrix jsonb not null check (jsonb_typeof(matrix) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.store_staff_members enable row level security;
alter table public.store_staff_permissions enable row level security;
revoke all on public.store_staff_members, public.store_staff_permissions from public, anon, authenticated;
grant select, insert, update on public.store_staff_members, public.store_staff_permissions to service_role;

-- Atomic reorder, only callable by the Worker service role. No elevated execution.
create or replace function public.store_reorder_categories(category_ids text[])
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if category_ids is null or cardinality(category_ids) < 1 or cardinality(category_ids) > 500
    or (select count(distinct id) from unnest(category_ids) as ids(id)) <> cardinality(category_ids)
    or (select count(*) from public.categories where id = any(category_ids) and deleted_at is null) <> cardinality(category_ids)
  then raise exception 'Invalid category order'; end if;
  update public.categories c set display_order = ids.ord, sort_order = ids.ord, updated_at = now()
    from unnest(category_ids) with ordinality as ids(id, ord)
    where c.id = ids.id and c.deleted_at is null;
end;
$$;
revoke all on function public.store_reorder_categories(text[]) from public, anon, authenticated;
grant execute on function public.store_reorder_categories(text[]) to service_role;
commit;
