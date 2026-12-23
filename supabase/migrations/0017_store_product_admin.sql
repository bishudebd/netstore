-- Product workflow and PDF registration: only the verified Worker may invoke.
-- No data deletion; retain old versions and customer entitlement records.
revoke all on public.product_files, public.product_versions, public.product_verifications, public.digital_files from anon, authenticated, public;
grant select, insert, update, delete on public.product_files, public.product_versions, public.product_verifications, public.digital_files to service_role;
revoke insert, update, delete on public.products from anon, authenticated, public;
grant select, insert, update on public.products to service_role;
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products for select
using ((status='published' and verification_status='published' and visibility='public' and deleted_at is null) or public.is_staff());

-- Keep the checklist and product state synchronized in the same transaction.
create or replace function public.store_product_workflow(p_id text,p_expected timestamptz,p_status text,p_checklist jsonb,p_notes text,p_actor text,p_scheduled timestamptz default null)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  p public.products%rowtype;
  v public.product_verifications%rowtype;
  h jsonb;
  review_time timestamptz;
begin
  select * into p from products where id=p_id for update;
  if not found or p.deleted_at is not null then raise exception 'Product not found' using errcode='P0002'; end if;
  if p.updated_at is distinct from p_expected then raise exception 'Product changed; reload and retry' using errcode='40001'; end if;
  if p_status not in ('draft','pending_review','verified','published','rejected','correction_required','archived','unpublished') then raise exception 'Invalid status' using errcode='22023'; end if;
  if p_status in ('verified','published') then
    if not (coalesce(p_checklist->>'descriptionReviewed','false')='true' and coalesce(p_checklist->>'pricingVerified','false')='true' and coalesce(p_checklist->>'fileIntegrityVerified','false')='true' and coalesce(p_checklist->>'contentFactChecked','false')='true') then
      raise exception 'Complete description, pricing, file integrity and manual content checks' using errcode='22023';
    end if;
    if not exists(select 1 from product_files f where f.product_id=p_id and f.kind='main_pdf' and f.is_active) then raise exception 'Attach a PDF first' using errcode='22023'; end if;
    if exists(select 1 from product_files f where f.product_id=p_id and f.kind='sample_pdf' and f.is_active) and coalesce(p_checklist->>'sampleChecked','false')<>'true' then raise exception 'Confirm sample PDF review' using errcode='22023'; end if;
    if not exists(select 1 from categories c where c.id=p.category_id and c.status='active' and c.deleted_at is null) then raise exception 'Choose an active category' using errcode='22023'; end if;
    if p_status='published' and p.verification_status not in ('verified','published') then raise exception 'Approve product before publishing' using errcode='22023'; end if;
    review_time:=now();
  end if;
  select * into v from product_verifications where product_id=p_id;
  h:=jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'status',p_status,'actorEmail',p_actor,'notes',p_notes,'timestamp',now())) || coalesce(v.history,'[]'::jsonb);
  insert into product_verifications(id,product_id,status,checklist,reviewer_notes,reviewer_email,verified_at,history,updated_at)
  values ('ver-'||gen_random_uuid(),p_id,p_status,p_checklist,p_notes,p_actor,review_time,h,now())
  on conflict(product_id) do update set status=excluded.status,checklist=excluded.checklist,reviewer_notes=excluded.reviewer_notes,reviewer_email=excluded.reviewer_email,verified_at=excluded.verified_at,history=excluded.history,updated_at=excluded.updated_at
  returning * into v;
  update products set verification_status=p_status,
    status=(case p_status when 'pending_review' then 'under_review' when 'verified' then 'approved' when 'published' then 'published' when 'archived' then 'archived' else 'draft' end)::product_status,
    scheduled_publish_at=p_scheduled, updated_at=now() where id=p_id returning * into p;
  return jsonb_build_object('product',to_jsonb(p),'verification',to_jsonb(v));
end;
$$;
revoke all on function public.store_product_workflow(text,timestamptz,text,jsonb,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.store_product_workflow(text,timestamptz,text,jsonb,text,text,timestamptz) to service_role;

-- Register a private PDF, version and the legacy download pointer atomically.
create or replace function public.store_attach_product_pdf(p_id text,p_file jsonb,p_notes text,p_update boolean,p_bucket text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  p public.products%rowtype;
  f public.product_files%rowtype;
  new_version text:=p_file->>'version';
  label text:=p_file->>'size_label';
  is_main boolean:=(p_file->>'kind')='main_pdf';
begin
  select * into p from products where id=p_id for update;
  if not found or p.deleted_at is not null then raise exception 'Product not found' using errcode='P0002'; end if;
  if is_main and exists(select 1 from product_versions where product_id=p_id and version=new_version) then raise exception 'Version already exists; enter a new version' using errcode='23505'; end if;
  update product_files set is_active=false where product_id=p_id and kind=p_file->>'kind' and is_active;
  insert into product_files(id,product_id,kind,source_type,file_name,storage_key,external_url,size_bytes,sha256,version,uploaded_by)
  values(p_file->>'id',p_id,p_file->>'kind',p_file->>'source_type',p_file->>'file_name',p_file->>'storage_key',p_file->>'external_url',(p_file->>'size_bytes')::bigint,p_file->>'sha256',new_version,p_file->>'uploaded_by') returning * into f;
  if is_main then
    update product_versions set is_current=false where product_id=p_id and is_current;
    insert into product_versions(product_id,version,changelog,file_size,change_notes,file_id,file_name,size_label,sha256,uploaded_by,is_current,update_eligible)
    values(p_id,new_version,p_notes,label,p_notes,f.id,f.file_name,label,f.sha256,f.uploaded_by,true,p_update);
    insert into digital_files(product_id,version,storage_bucket,storage_path,mime_type,size_bytes,sha256_checksum,source_type,original_file_name,external_url)
    values(p_id,new_version,p_bucket,f.storage_key,'application/pdf',f.size_bytes,f.sha256,f.source_type,f.file_name,f.external_url);
    update products set version=new_version,file_size=label,release_notes=p_notes,verification_status='draft',status='draft',scheduled_publish_at=null,updated_at=now() where id=p_id returning * into p;
  else
    update products set verification_status='draft',status='draft',scheduled_publish_at=null,updated_at=now() where id=p_id returning * into p;
  end if;
  return jsonb_build_object('product',to_jsonb(p),'file',to_jsonb(f));
end;
$$;
revoke all on function public.store_attach_product_pdf(text,jsonb,text,boolean,text) from public, anon, authenticated;
grant execute on function public.store_attach_product_pdf(text,jsonb,text,boolean,text) to service_role;

create or replace function public.store_rollback_product_pdf(p_id text,p_version uuid)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare p products%rowtype; v product_versions%rowtype; f product_files%rowtype;
begin
  select * into p from products where id=p_id for update;
  if not found or p.deleted_at is not null then raise exception 'Product not found' using errcode='P0002'; end if;
  select * into v from product_versions where id=p_version and product_id=p_id;
  if not found then raise exception 'Version not found' using errcode='P0002'; end if;
  select * into f from product_files where id=v.file_id and product_id=p_id and kind='main_pdf';
  if not found then raise exception 'Version file missing' using errcode='P0002'; end if;
  if not exists(select 1 from digital_files where product_id=p_id and storage_path=f.storage_key) then raise exception 'Download pointer missing' using errcode='P0002'; end if;
  update product_versions set is_current=(id=v.id) where product_id=p_id;
  update product_files set is_active=(id=f.id) where product_id=p_id and kind='main_pdf';
  -- Preserve older files, but make the selected edition the current legacy delivery pointer.
  update digital_files set created_at=now() where product_id=p_id and storage_path=f.storage_key;
  update products set version=v.version,file_size=v.size_label,release_notes='Rolled back to v'||v.version,verification_status='draft',status='draft',scheduled_publish_at=null,updated_at=now() where id=p_id returning * into p;
  return to_jsonb(p);
end;
$$;
revoke all on function public.store_rollback_product_pdf(text,uuid) from public, anon, authenticated;
grant execute on function public.store_rollback_product_pdf(text,uuid) to service_role;

-- Detach from the storefront without deleting the file or historic customer access.
create or replace function public.store_detach_product_pdf(p_id text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare p products%rowtype;
begin
  select * into p from products where id=p_id for update;
  if not found then raise exception 'Product not found' using errcode='P0002'; end if;
  update product_files set is_active=false where product_id=p_id and kind='main_pdf';
  update product_versions set is_current=false where product_id=p_id;
  update products set file_size='Pending Upload',status='draft',verification_status='draft',scheduled_publish_at=null,updated_at=now() where id=p_id returning * into p;
  return to_jsonb(p);
end;
$$;
revoke all on function public.store_detach_product_pdf(text) from public, anon, authenticated;
grant execute on function public.store_detach_product_pdf(text) to service_role;

create or replace function public.store_publish_due_products()
returns integer language plpgsql security invoker set search_path=public,pg_temp as $$
declare p record; n integer:=0;
begin
  for p in select x.id,x.updated_at,v.checklist,v.reviewer_notes from products x join product_verifications v on v.product_id=x.id
    where x.status='approved' and x.verification_status='verified' and v.status='verified' and x.deleted_at is null and x.scheduled_publish_at<=now() limit 20
  loop
    begin
      perform store_product_workflow(p.id,p.updated_at,'published',p.checklist,p.reviewer_notes,'scheduled-publication',null);
      n:=n+1;
    exception when others then
      -- Isolate a stale/incomplete scheduled product; never bypass the approval gate.
      null;
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.store_publish_due_products() from public, anon, authenticated;
grant execute on function public.store_publish_due_products() to service_role;
