/** Live-only checkout. Never trust client prices, user IDs, billing email or payment status. */
import type { Env } from './types.ts';
import { firebaseIdentity } from './storeAdmin.ts';
import { createSignedDownloadUrl, isSupabaseConfigured, supabaseRest, supabaseRpc } from './supabase.ts';
import { liveKeysConfigured, razorpayGet } from './paymentGateway.ts';
import { verifyRazorpayPaymentSignature } from './crypto.ts';
import { normalizeCheckoutPhone } from '../src/shared/commerce.ts';
type Json=(v:unknown,status?:number)=>Response;
type Quote={ok:boolean;error?:string;totalPaise:number;items:{itemId:string;title:string;unitPricePaise:number;version:string}[]};
type Item={product_id:string;title:string;price_paise:number;file_format:string;version:string};
type Ent={id:string;order_id:string;product_id:string;version:string;downloads_used:number;download_limit:number;expires_at:string;revoked:boolean;created_at:string};
type Order={id:string;invoice_number:string;checkout_firebase_uid:string;customer_name:string;customer_email:string;customer_phone:string;customer_state:string;subtotal_paise:number;total_paise:number;discount_paise:number;tax_paise:number;currency:string;payment_status:string;payment_method:string;razorpay_order_id:string|null;razorpay_payment_id:string|null;mode:string;created_at:string;updated_at:string;order_items:Item[];entitlements:Ent[]};
const idPattern=/^ORD-[a-f0-9]{32}$/;
const gatewayOrder=/^order_[A-Za-z0-9]+$/;
const gatewayPayment=/^pay_[A-Za-z0-9]+$/;
const orderSelect='id,invoice_number,checkout_firebase_uid,customer_name,customer_email,customer_phone,customer_state,subtotal_paise,total_paise,discount_paise,tax_paise,currency,payment_status,payment_method,razorpay_order_id,razorpay_payment_id,mode,created_at,updated_at,order_items(product_id,title,price_paise,file_format,version),entitlements(id,order_id,product_id,version,downloads_used,download_limit,expires_at,revoked,created_at)';
const safe=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
const validIds=(v:unknown):v is string[]=>Array.isArray(v)&&v.length>=1&&v.length<=20&&new Set(v).size===v.length&&v.every(i=>typeof i==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(i));
export const liveCheckoutConfigured=(env:Env)=>liveKeysConfigured(env)&&isSupabaseConfigured(env)&&Boolean(env.RAZORPAY_WEBHOOK_SECRET);
async function quote(env:Env,ids:string[]){return supabaseRpc<Quote>(env,'store_live_quote',{p_ids:ids});}
async function orderFor(env:Env,uid:string,id?:string){
 return supabaseRest<Order[]>(env,'orders?checkout_firebase_uid=eq.'+encodeURIComponent(uid)+(id?'&id=eq.'+encodeURIComponent(id):'')+'&mode=eq.live&select='+orderSelect+'&order=created_at.desc&limit='+(id?'1':'100'));
}
function customerOrder(o:Order){
  return {id:o.id,invoiceNumber:o.invoice_number,userId:o.checkout_firebase_uid,userName:o.customer_name,userEmail:o.customer_email,userPhone:o.customer_phone,userState:o.customer_state,items:o.order_items.map(i=>({productId:i.product_id,title:i.title,pricePaise:Number(i.price_paise),fileFormat:i.file_format||'PDF',version:i.version})),subtotalPaise:Number(o.subtotal_paise),discountPaise:Number(o.discount_paise),taxPaise:Number(o.tax_paise),totalPaise:Number(o.total_paise),currency:'INR',paymentStatus:o.payment_status,paymentMethod:o.payment_method||'Razorpay',razorpayOrderId:o.razorpay_order_id,razorpayPaymentId:o.razorpay_payment_id,mode:'live',createdAt:o.created_at,updatedAt:o.updated_at};
}
function customerEntitlements(o:Order){
 return o.entitlements.map(e=>{const item=o.order_items.find(i=>i.product_id===e.product_id);return {id:e.id,userId:o.checkout_firebase_uid,orderId:e.order_id,productId:e.product_id,productTitle:item?.title||'Purchased PDF',version:e.version,fileFormat:item?.file_format||'PDF',fileSize:'PDF',downloadsUsed:e.downloads_used,downloadLimit:e.download_limit,expiresAt:e.expires_at,revoked:e.revoked||o.payment_status!=='captured',createdAt:e.created_at};});
}
async function gatewayCreate(env:Env,amount:number,receipt:string){
 try{
  const r=await fetch('https://api.razorpay.com/v1/orders',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Basic '+btoa(env.RAZORPAY_KEY_ID+':'+env.RAZORPAY_KEY_SECRET),'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({amount,currency:'INR',receipt,partial_payment:false})});
  if(!r.ok)return null;
  const d=await r.json() as {id?:string;amount?:number;currency?:string;receipt?:string};
  return d.id&&gatewayOrder.test(d.id)&&d.amount===amount&&d.currency==='INR'&&d.receipt===receipt?d.id:null;
 }catch{return null;}
}
export async function handleLiveCheckout(request:Request,env:Env,url:URL,json:Json):Promise<Response|null>{
 const path=url.pathname, method=request.method;
 const invoiceMatch=/^\/api\/orders\/(ORD-[a-f0-9]{32})\/invoice$/.exec(path);
 if(!path.startsWith('/api/checkout/')&&path!=='/api/downloads/request-token'&&!invoiceMatch)return null;
 if(!isSupabaseConfigured(env))return json({ok:false,error:'Store database unavailable.'},503);
 if(path==='/api/checkout/quote'&&method==='POST'){
   const body=await request.json().catch(()=>null) as Record<string,unknown>|null;
   if(!validIds(body?.productIds))return json({ok:false,error:'Invalid cart.'},400);
   if(body?.couponCode)return json({ok:false,error:'No active coupon is available.'},400);
   const r=await quote(env,body.productIds);
   return r.ok&&r.data?.ok?json({ok:true,quote:r.data}):json({ok:false,error:r.data?.error||'Could not verify current product prices.'},r.ok?409:503);
 }
 const who=await firebaseIdentity(request);
 if(!who?.emailConfirmed)return json({ok:false,error:'Sign in and verify your email to continue securely.'},401);
 if(path==='/api/checkout/purchases'&&method==='GET'){
   const r=await orderFor(env,who.id);
   if(!r.ok)return json({ok:false,error:'Could not load your purchases.'},503);
   return json({ok:true,orders:(r.data||[]).map(customerOrder),entitlements:(r.data||[]).flatMap(customerEntitlements)});
 }
 if(invoiceMatch&&method==='GET'){
   const r=await orderFor(env,who.id,invoiceMatch[1]);const o=r.data?.[0];
   if(!r.ok||!o||o.payment_status!=='captured')return json({ok:false,error:'Receipt not available.'},404);
   return json({ok:true,invoice:{id:o.invoice_number,invoiceNumber:o.invoice_number,orderId:o.id,userId:who.id,customerName:o.customer_name,customerEmail:o.customer_email,customerPhone:o.customer_phone,merchantName:'NEToday Store',merchantLegalLine:'BorokFy Technologies · shop.netoday.in',merchantSupportEmail:'info@netoday.in',merchantGstin:null,subtotalPaise:Number(o.subtotal_paise),discountPaise:Number(o.discount_paise),taxPaise:Number(o.tax_paise),taxRatePercent:0,totalPaise:Number(o.total_paise),currency:'INR',paymentReference:o.razorpay_payment_id||'Free order',lineItems:o.order_items.map(i=>({itemId:i.product_id,itemType:'product',title:i.title,unitPricePaise:Number(i.price_paise),regularPricePaise:Number(i.price_paise),quantity:1})),status:'issued',issuedAt:o.updated_at}});
 }
 if(method!=='POST')return json({ok:false,error:'Method not allowed.'},405);
 const body=await request.json().catch(()=>null) as Record<string,unknown>|null;
 if(!body)return json({ok:false,error:'Invalid request.'},400);
 if(path==='/api/downloads/request-token'){
   const ent=safe(body.entitlementId,220),id=safe(body.orderId,80);
   if(!ent||!idPattern.test(id))return json({ok:false,error:'Missing purchase entitlement.'},400);
   const owned=await orderFor(env,who.id,id);const o=owned.data?.[0];
   if(!owned.ok||!o||o.payment_status!=='captured'||!o.entitlements.some(e=>e.id===ent))return json({ok:false,error:'Download not available.'},403);
   // The merchant may refund on Razorpay itself. Re-check the canonical payment
   // before issuing any paid download link even if a refund webhook was missed.
   if(Number(o.total_paise)>0){
     if(!o.razorpay_payment_id||!gatewayPayment.test(o.razorpay_payment_id))return json({ok:false,error:'Payment verification unavailable.'},403);
     const response=await razorpayGet(env,'payments/'+encodeURIComponent(o.razorpay_payment_id));
     if(!response?.ok)return json({ok:false,error:'Payment verification temporarily unavailable.'},503);
     const payment=await response.json() as {id?:string;order_id?:string;amount?:number;currency?:string;status?:string;captured?:boolean;amount_refunded?:number};
     if(payment.id!==o.razorpay_payment_id||payment.order_id!==o.razorpay_order_id||payment.amount!==Number(o.total_paise)||payment.currency!=='INR'||payment.status!=='captured'||payment.captured!==true||payment.amount_refunded!==0)return json({ok:false,error:'Payment is no longer eligible for a secure download. Contact support.'},403);
   }
   const r=await supabaseRpc<{ok:boolean;error?:string;storage_path?:string;downloads_used?:number}>(env,'store_live_download',{p_ent:ent,p_uid:who.id});
   if(!r.ok||!r.data?.ok||!r.data.storage_path)return json({ok:false,error:r.data?.error||'Download not available.'},403);
   const result=await createSignedDownloadUrl(env,'paid-pdfs',r.data.storage_path,480);
   return result.ok&&result.signedUrl?json({ok:true,downloadUrl:result.signedUrl,ttlMinutes:8,downloadsUsed:r.data.downloads_used}):json({ok:false,error:'Could not generate a private link. Contact support.'},503);
 }
 if(!liveCheckoutConfigured(env))return json({ok:false,error:'Secure payment service temporarily unavailable.'},503);
 if(path==='/api/checkout/create-order'){
   const name=safe(body.customerName,120),phone=normalizeCheckoutPhone(body.customerPhone),key=safe(body.idempotencyKey,120),state=safe(body.customerState,80);
   if(!validIds(body.productIds)||!name||!phone||body.acceptedTerms!==true||safe(body.customerEmail,254).toLowerCase()!==who.email||!/^[-_A-Za-z0-9]{12,120}$/.test(key)||!Number.isSafeInteger(body.expectedTotalPaise)||body.couponCode)return json({ok:false,error:'Check name, verified email, mobile number, cart, and terms.'},400);
   const q=await quote(env,body.productIds);
   if(!q.ok||!q.data?.ok||q.data.totalPaise!==body.expectedTotalPaise)return json({ok:false,error:q.data?.error||'Price changed. Refresh checkout before paying.'},409);
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(who.id+'|'+key));
   const id='ORD-'+Array.from(new Uint8Array(digest).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
   const existing=await orderFor(env,who.id,id);
   if(!existing.ok)return json({ok:false,error:'Could not check existing order.'},503);
   const old=existing.data?.[0];
   if(old&&(Number(old.total_paise)!==q.data.totalPaise||old.order_items.map(i=>i.product_id).sort().join('|')!==[...body.productIds].sort().join('|')))return json({ok:false,error:'Cart changed. Refresh checkout.'},409);
   if(old&&old.payment_status!=='pending'&&old.payment_status!=='captured')return json({ok:false,error:'Existing order cannot be retried. Refresh checkout.'},409);
   if(old?.payment_status==='captured'&&q.data.totalPaise>0)return json({ok:false,error:'This order is already paid. Open your library.'},409);
   let rzp=old?.razorpay_order_id||null;
   if(q.data.totalPaise>0&&!rzp){rzp=await gatewayCreate(env,q.data.totalPaise,id);if(!rzp)return json({ok:false,error:'Razorpay could not prepare the order. No payment was made.'},502);}
   const saved=await supabaseRpc<{ok:boolean;error?:string;orderId:string;invoiceNumber:string;razorpayOrderId?:string;paymentStatus:string}>(env,'store_live_create',{p_id:id,p_uid:who.id,p_email:who.email,p_name:name,p_phone:phone,p_state:state,p_ids:body.productIds,p_amount:q.data.totalPaise,p_rzp:rzp});
   if(!saved.ok||!saved.data?.ok)return json({ok:false,error:saved.data?.error||'Order could not be saved. No payment was requested.'},503);
   return json({...saved.data,mode:'live',freeOrder:q.data.totalPaise===0,razorpayKeyId:q.data.totalPaise>0?env.RAZORPAY_KEY_ID:undefined,amountPaise:q.data.totalPaise,currency:'INR',quote:q.data});
 }
 if(path==='/api/checkout/verify-payment'){
   const id=safe(body.orderId,80),rzp=safe(body.razorpayOrderId,80),pay=safe(body.razorpayPaymentId,80),sig=safe(body.razorpaySignature,128);
   if(!idPattern.test(id)||!gatewayOrder.test(rzp)||!gatewayPayment.test(pay)||!/^[a-fA-F0-9]{64}$/.test(sig)||body.demoOutcome)return json({ok:false,error:'Invalid payment verification fields.'},400);
   const r=await orderFor(env,who.id,id);const o=r.data?.[0];
   if(!r.ok||!o||o.razorpay_order_id!==rzp||!o.order_items.length||o.total_paise<=0)return json({ok:false,error:'Order not found.'},404);
   if(!await verifyRazorpayPaymentSignature(env.RAZORPAY_KEY_SECRET!,o.razorpay_order_id,pay,sig))return json({ok:false,error:'Invalid payment signature.'},401);
   if(o.payment_status==='captured'&&o.razorpay_payment_id===pay)return json({ok:true,paymentStatus:'captured',orderId:id,razorpayPaymentId:pay});
   if(!['pending','authorized','failed'].includes(o.payment_status))return json({ok:false,error:'Order cannot be confirmed.'},409);
   const payRes=await razorpayGet(env,'payments/'+encodeURIComponent(pay));
   if(!payRes?.ok)return json({ok:false,paymentStatus:'pending',error:'Payment is being verified. Check your library shortly; do not pay again.'},503);
   const p=await payRes.json() as {id?:string;order_id?:string;amount?:number;currency?:string;status?:string;captured?:boolean;method?:string};
   if(p.id!==pay||p.order_id!==rzp||p.amount!==Number(o.total_paise)||p.currency!=='INR')return json({ok:false,error:'Payment details do not match the order.'},409);
   if(p.status!=='captured'||p.captured!==true)return json({ok:true,paymentStatus:'pending',orderId:id,message:'Payment is awaiting capture. Please do not pay again.'});
   const confirmed=await supabaseRpc<{ok:boolean}>(env,'confirm_captured_payment',{p_order_id:id,p_razorpay_order_id:rzp,p_razorpay_payment_id:pay,p_amount_paise:p.amount,p_currency:'INR',p_method:p.method||'razorpay'});
   if(!confirmed.ok||!confirmed.data?.ok)return json({ok:false,paymentStatus:'pending',error:'Payment recorded by gateway; access is being verified. Do not pay again.'},503);
   return json({ok:true,paymentStatus:'captured',orderId:id,razorpayPaymentId:pay});
 }
 return json({ok:false,error:'Checkout API route not found.'},404);
}
