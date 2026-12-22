-- NEToday Digital Store — Support external HTTPS PDF URL links alongside private uploaded PDFs
-- Strictly server/service-role only (existing RLS on public.digital_files blocks browser reads)

alter table public.digital_files
  add column if not exists source_type text not null default 'upload'
    check (source_type in ('upload', 'url')),
  add column if not exists external_url text,
  add column if not exists original_file_name text;

alter table public.digital_files
  drop constraint if exists chk_digital_file_source_valid;

alter table public.digital_files
  add constraint chk_digital_file_source_valid
  check (
    (source_type = 'upload' and storage_path is not null) or
    (source_type = 'url' and external_url is not null and external_url ~ '^https://')
  );

-- Allow products to record non-sensitive source metadata without leaking private URLs
create index if not exists idx_digital_files_product_created
  on public.digital_files (product_id, created_at desc);

-- Update consume_download_entitlement so both uploaded storage files and linked HTTPS PDFs are returned safely
create or replace function public.consume_download_entitlement(
  p_entitlement_id text,
  p_user_id uuid,
  p_watermark_ref text,
  p_ttl_minutes integer default 8
)
returns jsonb
language plpgsql
security definer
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

  if v_ent.user_id <> p_user_id then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  if v_ent.revoked then
    return jsonb_build_object('ok', false, 'error', 'entitlement_revoked');
  end if;

  if v_ent.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'entitlement_expired');
  end if;

  if v_ent.downloads_used >= v_ent.download_limit then
    return jsonb_build_object('ok', false, 'error', 'download_limit_reached');
  end if;

  select * into v_file
  from public.digital_files
  where product_id = v_ent.product_id
  order by created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'file_not_attached');
  end if;

  update public.entitlements
  set downloads_used = downloads_used + 1
  where id = v_ent.id;

  insert into public.download_logs (
    user_id, entitlement_id, order_id, product_id, watermark_ref, token_ttl_minutes
  ) values (
    p_user_id, v_ent.id, v_ent.order_id, v_ent.product_id, p_watermark_ref, greatest(5, least(10, p_ttl_minutes))
  );

  return jsonb_build_object(
    'ok', true,
    'source_type', v_file.source_type,
    'storage_bucket', coalesce(v_file.storage_bucket, 'paid-pdfs'),
    'storage_path', v_file.storage_path,
    'external_url', v_file.external_url,
    'file_name', v_file.original_file_name,
    'downloads_used', v_ent.downloads_used + 1,
    'download_limit', v_ent.download_limit
  );
end;
$$;
