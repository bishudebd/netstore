/** Production-only Razorpay connection and webhook handling.
 * The merchant account serves multiple domains. We only persist events for
 * orders created by this Worker and never store another store's webhook payload.
 */
import type { Env } from './types.ts';
import { verifyRazorpayWebhookSignature } from './crypto.ts';
import { isSupabaseConfigured, supabaseRest, supabaseRpc } from './supabase.ts';

type Json = (data: unknown, status?: number) => Response;
type Row = { id: string; razorpay_order_id: string; razorpay_payment_id: string|null; total_paise: number; currency: string; mode: string; payment_status: string };
const paymentId = (v: unknown): v is string => typeof v === 'string' && /^pay_[A-Za-z0-9]+$/.test(v);
const orderId = (v: unknown): v is string => typeof v === 'string' && /^order_[A-Za-z0-9]+$/.test(v);
export function liveKeysConfigured(env: Env) {
  return env.RAZORPAY_MODE === 'live' && /^rzp_live_[A-Za-z0-9]+$/.test(env.RAZORPAY_KEY_ID||'') && Boolean(env.RAZORPAY_KEY_SECRET);
}
export async function razorpayGet(env: Env, path: string) {
  if (!liveKeysConfigured(env)) return null;
  try {
    return await fetch('https://api.razorpay.com/v1/'+path,{
      headers:{Authorization:'Basic '+btoa(env.RAZORPAY_KEY_ID+':'+env.RAZORPAY_KEY_SECRET),Accept:'application/json'},
      // Workers before compatibility date 2026-12-22 reject redirect:'error'
      // before sending the request. Manual mode does not follow redirects and
      // callers reject every non-2xx response, protecting the Basic credential.
      redirect:'manual',signal:AbortSignal.timeout(10000)
    });
  } catch { return null; }
}
export async function testLiveGateway(env: Env, json: Json) {
  const configured=liveKeysConfigured(env);
  if(!configured) return json({ok:false,configured:false,mode:'live',error:'Live Razorpay key ID or secret is missing or mismatched.'},503);
  // Read-only API authentication check. Never create an order, charge a card,
  // expose an upstream payload, or return a private key in this operation.
  const response=await razorpayGet(env,'orders?count=1');
  if(!response?.ok) {
    const status=response?.status;
    await response?.body?.cancel().catch(()=>{});
    const error=status===401?'Razorpay rejected the API credentials.':
      status===403?'Razorpay denied API access (HTTP 403). Check API access restrictions.':
      status&&status>=300&&status<400?'Razorpay returned a redirect; it was blocked for security.':
      status?'Razorpay API returned HTTP '+status+'.':'Could not reach Razorpay API (network or runtime error).';
    return json({ok:false,configured,mode:'live',error},502);
  }
  await response.body?.cancel().catch(()=>{});
  return json({ok:true,configured,mode:'live',message:'Live Razorpay API authentication succeeded. No money was moved. Live checkout uses server-verified prices and captured payment checks.'});
}
export function gatewaySettings(env: Env) {
  return {
    ok:true,
    settings:{enabled:liveKeysConfigured(env)&&isSupabaseConfigured(env)&&Boolean(env.RAZORPAY_WEBHOOK_SECRET),mode:'live',merchantDisplayName:'NEToday Store',merchantSupportEmail:'info@netoday.in',merchantGstin:'',gstEnabled:false,gstRatePercent:0,revokeAccessOnRefund:true},
    secretsStatus:{publicKeyId:env.RAZORPAY_KEY_ID ? env.RAZORPAY_KEY_ID.slice(0,9)+'••••'+env.RAZORPAY_KEY_ID.slice(-4) : '',
      keyIdConfigured:Boolean(env.RAZORPAY_KEY_ID),keySecretConfigured:Boolean(env.RAZORPAY_KEY_SECRET),webhookSecretConfigured:Boolean(env.RAZORPAY_WEBHOOK_SECRET),
      envMode:'live',webhookUrl:'https://shop.netoday.in/api/webhooks/razorpay',manualSetupCommands:[]},
    lastSuccessfulTransaction:null,recentNotifications:[]
  };
}
export async function handleProductionWebhook(request: Request,env: Env,json: Json):Promise<Response> {
  if(!env.RAZORPAY_WEBHOOK_SECRET || !isSupabaseConfigured(env)) return json({ok:false,error:'Webhook not configured.'},503);
  const sig=request.headers.get('x-razorpay-signature')||'';
  if(!/^[a-fA-F0-9]{64}$/.test(sig)) return json({ok:false,error:'Invalid webhook signature.'},401);
  const raw=await request.text();
  if(!raw||raw.length>512_000) return json({ok:false,error:'Invalid webhook body.'},400);
  if(!await verifyRazorpayWebhookSignature(env.RAZORPAY_WEBHOOK_SECRET,raw,sig)) return json({ok:false,error:'Invalid webhook signature.'},401);
  let data: {event?:string;payload?:{payment?:{entity?:{id?:string;order_id?:string;amount?:number;currency?:string;status?:string}},order?:{entity?:{id?:string}}}};
  try {data=JSON.parse(raw);}catch{return json({ok:false,error:'Invalid JSON.'},400);}
  const event=data?.event, payment=data?.payload?.payment?.entity;
  // Account-wide notifications include WooCommerce. Never process or log
  // unsupported events, test-mode records, or orders outside this database.
  if(event!=='payment.captured'&&event!=='order.paid')return json({ok:true,ignored:true});
  if(!paymentId(payment?.id)||!orderId(payment?.order_id))return json({ok:true,ignored:true});
  const found=await supabaseRest<Row[]>(env,'orders?razorpay_order_id=eq.'+encodeURIComponent(payment.order_id)+'&select=id,razorpay_order_id,razorpay_payment_id,total_paise,currency,mode,payment_status&limit=1');
  if(!found.ok)return json({ok:false,error:'Order lookup unavailable.'},503);
  const order=found.data?.[0];
  if(!order||order.mode!=='live')return json({ok:true,ignored:true});
  if(order.payment_status==='captured'&&order.razorpay_payment_id===payment.id)return json({ok:true,duplicate:true});
  if(!['pending','authorized','failed'].includes(order.payment_status))return json({ok:true,ignored:true});
  // Never trust browser amount, notes, or even an authorized (uncaptured)
  // payment. Fetch the canonical captured payment from Razorpay itself.
  const response=await razorpayGet(env,'payments/'+encodeURIComponent(payment.id));
  if(!response?.ok)return json({ok:false,error:'Payment verification unavailable.'},503);
  const verified=await response.json() as {id?:string;order_id?:string;amount?:number;currency?:string;status?:string;captured?:boolean;method?:string};
  if(verified.id!==payment.id||verified.order_id!==order.razorpay_order_id||verified.amount!==Number(order.total_paise)||verified.currency!=='INR'||order.currency!=='INR'||verified.status!=='captured'||verified.captured!==true)return json({ok:false,error:'Captured payment does not match the order.'},409);
  const lines=await supabaseRest<{id:string}[]>(env,'order_items?order_id=eq.'+encodeURIComponent(order.id)+'&select=id&limit=1');
  if(!lines.ok||!lines.data?.length)return json({ok:false,error:'Order has no verified line items.'},409);
  const result=await supabaseRpc<{ok:boolean}>(env,'confirm_captured_payment',{
    p_order_id:order.id,p_razorpay_order_id:order.razorpay_order_id,p_razorpay_payment_id:verified.id,p_amount_paise:verified.amount,p_currency:'INR',p_method:verified.method||'razorpay'
  });
  if(!result.ok||!result.data?.ok)return json({ok:false,error:'Payment fulfillment unavailable.'},503);
  // Transactional RPC provides idempotency. Log a minimal receipt, not the
  // full payload (which may contain customer details).
  const eventId=request.headers.get('x-razorpay-event-id');
  if(eventId&&/^[A-Za-z0-9_-]{1,128}$/.test(eventId)){
    await supabaseRest(env,'payment_events',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify({event_id:eventId,event_type:event,razorpay_order_id:order.razorpay_order_id,razorpay_payment_id:verified.id,payload:{event},processed:true,processed_at:new Date().toISOString()})}).catch(()=>null);
  }
  return json({ok:true});
}
