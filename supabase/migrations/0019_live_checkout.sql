-- Live storefront uses verified Firebase identity. Keep the UUID auth FK for existing Supabase customers.
alter table public.orders add column if not exists checkout_firebase_uid text;
create index if not exists orders_checkout_firebase_uid_idx on public.orders(checkout_firebase_uid,created_at desc) where checkout_firebase_uid is not null;

create or replace function public.store_live_quote(p_ids text[])
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare v_items jsonb; v_total bigint;
begin
  if p_ids is null or cardinality(p_ids) not between 1 and 20 or cardinality(p_ids)<>(select count(distinct x) from unnest(p_ids) x) then
    return jsonb_build_object('ok',false,'error','Invalid cart.');
  end if;
  select jsonb_agg(jsonb_build_object('itemId',p.id,'itemType','product','title',p.title,'categoryId',p.category_id,'unitPricePaise',case when p.is_free then 0 else p.discounted_price_paise end,'regularPricePaise',p.regular_price_paise,'quantity',1,'version',p.version,'fileFormat',p.file_format) order by p.id),
         coalesce(sum(case when p.is_free then 0 else p.discounted_price_paise end),0)
    into v_items,v_total from public.products p
    where p.id=any(p_ids) and p.status='published' and p.verification_status='published' and p.visibility='public' and p.deleted_at is null
      and (p.is_free or p.discounted_price_paise>=100)
      and exists(select 1 from public.product_files f join storage.objects s on s.bucket_id='paid-pdfs' and s.name=f.storage_key
          where f.product_id=p.id and f.kind='main_pdf' and f.source_type='upload' and f.is_active and f.version=p.version and f.mime_type='application/pdf' and f.size_bytes>0);
  if v_items is null or jsonb_array_length(v_items)<>cardinality(p_ids) then return jsonb_build_object('ok',false,'error','One or more editions are unavailable for secure delivery. Remove them and try again.'); end if;
  if v_total>10000000 then return jsonb_build_object('ok',false,'error','Cart total exceeds the checkout limit.'); end if;
  return jsonb_build_object('ok',true,'items',v_items,'subtotalPaise',v_total,'discountPaise',0,'taxPaise',0,'taxRatePercent',0,'totalPaise',v_total);
end $$;

create or replace function public.store_live_create(p_id text,p_uid text,p_email text,p_name text,p_phone text,p_state text,p_ids text[],p_amount bigint,p_rzp text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare q jsonb; i jsonb; v_order public.orders%rowtype;
begin
  if p_uid is null or length(p_uid) not between 1 and 128 or p_email is null or p_name is null or length(p_name) not between 1 and 120
      or p_phone !~ '^\+91[6-9][0-9]{9}$' or p_id !~ '^ORD-[a-f0-9]{32}$' then return jsonb_build_object('ok',false,'error','Invalid order details.'); end if;
  if p_amount is null or p_amount<0 or (p_amount=0 and p_rzp is not null) or (p_amount>0 and (p_rzp is null or p_rzp !~ '^order_[A-Za-z0-9]+$')) then return jsonb_build_object('ok',false,'error','Invalid gateway order.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id,0));
  select * into v_order from public.orders where id=p_id;
  if found then
    if v_order.checkout_firebase_uid is distinct from p_uid or v_order.total_paise<>p_amount
        or (select array_agg(product_id order by product_id) from public.order_items where order_id=p_id) is distinct from (select array_agg(x order by x) from unnest(p_ids) x) then
      return jsonb_build_object('ok',false,'error','Checkout details changed. Refresh and try again.');
    end if;
    return jsonb_build_object('ok',true,'orderId',v_order.id,'invoiceNumber',v_order.invoice_number,'razorpayOrderId',v_order.razorpay_order_id,'paymentStatus',v_order.payment_status);
  end if;
  -- Lock products before rechecking the exact persisted price and delivery readiness.
  perform 1 from public.products where id=any(p_ids) order by id for share;
  q:=public.store_live_quote(p_ids);
  if not coalesce((q->>'ok')::boolean,false) or (q->>'totalPaise')::bigint<>p_amount then return jsonb_build_object('ok',false,'error','Price or availability changed. Please refresh checkout.'); end if;
  insert into public.orders(id,invoice_number,checkout_firebase_uid,customer_name,customer_email,customer_phone,customer_state,subtotal_paise,total_paise,mode,payment_mode,razorpay_order_id,terms_accepted_at,payment_status,payment_method,fulfillment_status)
  values(p_id,'INV-'||substr(p_id,5),p_uid,p_name,p_email,p_phone,nullif(p_state,''),p_amount,p_amount,'live','live',p_rzp,now(),(case when p_amount=0 then 'captured' else 'pending' end)::public.payment_status,case when p_amount=0 then 'Free order' else null end,case when p_amount=0 then 'fulfilled' else 'pending' end);
  for i in select value from jsonb_array_elements(q->'items') loop
    insert into public.order_items(order_id,product_id,title,price_paise,file_format,version)
    values(p_id,i->>'itemId',i->>'title',(i->>'unitPricePaise')::bigint,i->>'fileFormat',i->>'version');
    if p_amount=0 then
      insert into public.entitlements(id,user_email,order_id,product_id,version,download_limit,expires_at)
      select 'ent-'||p_id||'-'||p.id,p_email,p_id,p.id,p.version,p.download_limit,now()+make_interval(days=>p.access_duration_days) from public.products p where p.id=i->>'itemId';
    end if;
  end loop;
  return jsonb_build_object('ok',true,'orderId',p_id,'invoiceNumber','INV-'||substr(p_id,5),'razorpayOrderId',p_rzp,'paymentStatus',case when p_amount=0 then 'captured' else 'pending' end);
end $$;

create or replace function public.store_live_download(p_ent text,p_uid text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare e public.entitlements%rowtype; f public.product_files%rowtype;
begin
  select en.* into e from public.entitlements en join public.orders o on o.id=en.order_id where en.id=p_ent and o.checkout_firebase_uid=p_uid and o.mode='live' and o.payment_status='captured' for update of en;
  if not found or e.revoked or e.expires_at<=now() or e.downloads_used>=e.download_limit then return jsonb_build_object('ok',false,'error','Download not available or limit reached.'); end if;
  select pf.* into f from public.product_files pf join storage.objects s on s.bucket_id='paid-pdfs' and s.name=pf.storage_key
    where pf.product_id=e.product_id and pf.version=e.version and pf.kind='main_pdf' and pf.source_type='upload' and pf.is_active and pf.mime_type='application/pdf' order by pf.uploaded_at desc limit 1;
  if not found then return jsonb_build_object('ok',false,'error','Purchased PDF is unavailable. Contact support.'); end if;
  update public.entitlements set downloads_used=downloads_used+1 where id=e.id;
  insert into public.download_logs(entitlement_id,order_id,product_id,watermark_ref,token_ttl_minutes,user_email)
    values(e.id,e.order_id,e.product_id,e.order_id,8,e.user_email);
  return jsonb_build_object('ok',true,'storage_path',f.storage_key,'downloads_used',e.downloads_used+1);
end $$;

revoke all on function public.store_live_quote(text[]) from public,anon,authenticated;
revoke all on function public.store_live_create(text,text,text,text,text,text,text[],bigint,text) from public,anon,authenticated;
revoke all on function public.store_live_download(text,text) from public,anon,authenticated;
grant execute on function public.store_live_quote(text[]) to service_role;
grant execute on function public.store_live_create(text,text,text,text,text,text,text[],bigint,text) to service_role;
grant execute on function public.store_live_download(text,text) to service_role;
