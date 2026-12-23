-- Owner can publish a product directly, without recording fabricated checklist approvals.
-- Server authorization remains restricted to the Super Admin; this RPC is service-role only.
create or replace function public.store_direct_publish_product(p_id text,p_expected timestamptz,p_actor text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  p public.products%rowtype;
  v public.product_verifications%rowtype;
  h jsonb;
  note text := 'Published directly by Super Admin; separate manual verification not required.';
begin
  select * into p from public.products where id=p_id for update;
  if not found or p.deleted_at is not null then raise exception 'Product not found' using errcode='P0002'; end if;
  if p.updated_at is distinct from p_expected then raise exception 'Product changed; reload and retry' using errcode='40001'; end if;
  if not exists(select 1 from public.categories c where c.id=p.category_id and c.status='active' and c.deleted_at is null) then
    raise exception 'Choose an active category' using errcode='22023';
  end if;
  if not exists(select 1 from public.product_files f where f.product_id=p_id and f.kind='main_pdf' and f.is_active) then
    raise exception 'Attach a PDF first' using errcode='22023';
  end if;
  if length(trim(coalesce(p.title,'')))=0 or (not p.is_free and (p.discounted_price_paise is null or p.discounted_price_paise<=0)) then
    raise exception 'Complete the product title and price' using errcode='22023';
  end if;
  select * into v from public.product_verifications where product_id=p_id;
  if p.status='published' and p.verification_status='published' then
    return jsonb_build_object('product',to_jsonb(p),'verification',to_jsonb(v));
  end if;
  h:=jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'status','published','actorEmail',p_actor,'notes',note,'timestamp',now())) || coalesce(v.history,'[]'::jsonb);
  insert into public.product_verifications(id,product_id,status,checklist,reviewer_notes,reviewer_email,verified_at,history,updated_at)
  values ('ver-'||gen_random_uuid(),p_id,'published',
    case when v.status='verified' and p.verification_status='verified' then v.checklist else '{}'::jsonb end,
    note,p_actor,case when v.status='verified' and p.verification_status='verified' then v.verified_at else null end,h,now())
  on conflict(product_id) do update set status=excluded.status,checklist=excluded.checklist,reviewer_notes=excluded.reviewer_notes,reviewer_email=excluded.reviewer_email,verified_at=excluded.verified_at,history=excluded.history,updated_at=excluded.updated_at
  returning * into v;
  update public.products set status='published',verification_status='published',
    scheduled_publish_at=null,updated_at=now() where id=p_id returning * into p;
  return jsonb_build_object('product',to_jsonb(p),'verification',to_jsonb(v));
end;
$$;
revoke all on function public.store_direct_publish_product(text,timestamptz,text) from public, anon, authenticated;
grant execute on function public.store_direct_publish_product(text,timestamptz,text) to service_role;
