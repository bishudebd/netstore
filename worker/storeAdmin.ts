/** Production category management and owner-controlled Firebase staff access.
 * Only these routes accept Firebase identities; other Worker APIs retain their
 * existing authentication until their individual authorization is integrated.
 */
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { ALL_PERMISSIONS, DEFAULT_ROLE_MATRIX, type PermissionKey, type RoleMatrix } from '../src/shared/siteBuilder.ts';
import { validateCategoryPayload, wouldCreateCategoryCycle, type ExtendedCategoryRecord } from '../src/shared/productCatalog.ts';
import { isSupabaseConfigured, supabaseRest, verifySupabaseUser, supabaseRpc } from './supabase.ts';
import type { Env, AuthenticatedUser } from './types.ts';
import type { CommerceOrder, InvoiceRecord } from '../src/shared/commerce.ts';
import { gatewaySettings, testLiveGateway } from './paymentGateway.ts';
import { handleProductAdmin, productAdminRoute } from './storeProducts.ts';
import { handleCmsAdmin, cmsAdminRoute } from './storeCms.ts';
import { handleMediaAdmin, mediaAdminRoute } from './storeMedia.ts';

const OWNER_EMAIL = 'bishudeb@netoday.in';
const STAFF_ROLES = ['admin','product_editor','content_reviewer','marketing_manager','customer_support','finance_manager'];
const LOCKED_PERMISSIONS = new Set(['manage_permissions','rbac.manage']);
type StaffRow = { email: string; display_name: string; role: string; status: 'active'|'disabled'; firebase_uid: string|null; created_at: string; updated_at: string };
type Row = Record<string, unknown>;
type Actor = AuthenticatedUser & { permissions: PermissionKey[] };
type Json = (data: unknown, status?: number, extra?: Record<string,string>) => Response;
const safeId = (id: string) => /^[a-zA-Z0-9_-]{1,80}$/.test(id);
const staffFilter = (email: string) => 'email=eq.'+encodeURIComponent(email);
const asStaff = (s: StaffRow) => ({ email: s.email, name: s.display_name, role: s.role, status: s.status, joined: Boolean(s.firebase_uid), createdAt:s.created_at, updatedAt:s.updated_at });
const asCategory = (r: Row): ExtendedCategoryRecord => ({
  id: String(r.id), name: String(r.name), slug: String(r.slug), description: String(r.description||''),
  order:Number(r.display_order||0), status:r.status as ExtendedCategoryRecord['status'],
  parentId:r.parent_id ? String(r.parent_id) : undefined, iconName:String(r.icon_name||'BookOpen'),
  coverImage:typeof r.cover_image==='string'?r.cover_image:undefined,
  seoTitle:typeof r.seo_title==='string'?r.seo_title:undefined,
  metaDescription:typeof r.meta_description==='string'?r.meta_description:undefined,
  featured:Boolean(r.featured), deletedAt:r.deleted_at?String(r.deleted_at):null, updatedAt:String(r.updated_at||'')
});
const sanitizeMatrix = (value: unknown): RoleMatrix | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const allowed = new Set(ALL_PERMISSIONS.map(p=>p.key));
  const result: RoleMatrix = { super_admin: ALL_PERMISSIONS.map(p=>p.key), customer: [] };
  for (const role of STAFF_ROLES) {
    if (!Array.isArray(source[role])) return null;
    result[role] = [...new Set((source[role] as unknown[]).filter((p):p is PermissionKey => typeof p==='string' && allowed.has(p as PermissionKey) && !LOCKED_PERMISSIONS.has(p)))];
  }
  return result;
};
async function readMatrix(env: Env): Promise<RoleMatrix | null> {
  const r = await supabaseRest<{matrix:unknown}[]>(env,'store_staff_permissions?id=eq.default&select=matrix&limit=1');
  if (!r.ok) return null;
  return r.data?.length ? sanitizeMatrix(r.data[0].matrix) : sanitizeMatrix(DEFAULT_ROLE_MATRIX);
}
export async function firebaseIdentity(request: Request): Promise<AuthenticatedUser | null> {
  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if (!token || token.length>12000) return null;
  // Unverified token claims used ONLY as a project/type prefilter, never as authorization.
  let claims: {aud?:string;iss?:string;sub?:string;iat?:number};
  try {
    const part=token.split('.')[1]; if(!part) return null;
    claims=JSON.parse(atob(part.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(part.length/4)*4,'=')));
  } catch { return null; }
  if (claims.aud!==firebaseConfig.projectId || claims.iss!=='https://securetoken.google.com/'+firebaseConfig.projectId) return null;
  try {
    const res=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(firebaseConfig.apiKey),{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})
    });
    if (!res.ok) return null;
    const body=await res.json() as {users?:{localId?:string;email?:string;emailVerified?:boolean;disabled?:boolean;validSince?:string}[]};
    const u=body.users?.[0];
    if (!u?.localId || u.localId!==claims.sub || !u.email || !u.emailVerified || u.disabled ||
      (u.validSince && Number(claims.iat||0)<Number(u.validSince))) return null;
    return {id:u.localId,email:u.email.toLowerCase(),emailConfirmed:true,role:'customer'};
  } catch { return null; }
}
async function actorFor(request: Request, env:Env):Promise<Actor|null> {
  const firebase=await firebaseIdentity(request);
  if (firebase) {
    // Same verified owner identity as the original application, checked by Google's server.
    if (firebase.email===OWNER_EMAIL) return {...firebase,role:'super_admin',permissions:ALL_PERMISSIONS.map(p=>p.key)};
    const r=await supabaseRest<StaffRow[]>(env,'store_staff_members?'+staffFilter(firebase.email)+'&status=eq.active&limit=1');
    const row=r.ok?r.data?.[0]:undefined;
    if (!row || row.email!==firebase.email || !STAFF_ROLES.includes(row.role) || (row.firebase_uid && row.firebase_uid!==firebase.id)) return {...firebase,permissions:[]};
    if (!row.firebase_uid) {
      const bound=await supabaseRest<StaffRow[]>(env,'store_staff_members?'+staffFilter(firebase.email)+'&firebase_uid=is.null&status=eq.active',
        {method:'PATCH',body:JSON.stringify({firebase_uid:firebase.id,updated_at:new Date().toISOString()})});
      if (!bound.ok || !bound.data?.length) return {...firebase,permissions:[]};
    }
    const matrix=await readMatrix(env);
    return {...firebase,role:row.role,permissions:matrix?.[row.role]||[]};
  }
  // Existing Supabase identities still use authoritative DB roles; only verified
  // super-admins can administer staff. Unauthenticated requests fail closed.
  const user=await verifySupabaseUser(request,env).catch(()=>null);
  if (!user?.emailConfirmed) return null;
  if (user.role==='super_admin') return {...user,permissions:ALL_PERMISSIONS.map(p=>p.key)};
  const matrix=await readMatrix(env);
  return {...user,permissions:matrix?.[user.role]||[]};
}
async function log(env: Env, actor: Actor, action:string, target:string, details:string) {
  // Actor ID in Supabase audit_logs is a UUID; Firebase UID must not be written there.
  await supabaseRest(env,'audit_logs',{method:'POST',body:JSON.stringify({actor_email:actor.email,actor_role:actor.role,action,target,details})});
}
function writePayload(d:Partial<ExtendedCategoryRecord>,order:number):Row {
  return {name:d.name,slug:d.slug,description:d.description||'',parent_id:d.parentId||null,icon_name:d.iconName||'BookOpen',
    cover_image:d.coverImage||null,seo_title:d.seoTitle||d.name,meta_description:d.metaDescription||'',featured:Boolean(d.featured),
    status:d.status||'active',display_order:order,sort_order:order,updated_at:new Date().toISOString()};
}
const has = (a:Actor, permission:PermissionKey) => a.role==='super_admin'||a.permissions.includes(permission);
// Read-only live commerce ledger. Uses the same server-verified owner identity as other admin modules.
type LiveOrderRow = { id:string; invoice_number:string; user_id:string|null; checkout_firebase_uid:string|null; customer_name:string; customer_email:string; customer_phone:string|null; customer_state:string|null; subtotal_paise:number; discount_paise:number; tax_paise:number; total_paise:number; refunded_paise:number|null; payment_status:string; fulfillment_status:string|null; payment_method:string|null; razorpay_order_id:string|null; razorpay_payment_id:string|null; coupon_code:string|null; terms_accepted_at:string|null; created_at:string; updated_at:string; order_items:{product_id:string; title:string; price_paise:number}[]; entitlements:{product_id:string; revoked:boolean}[]; payments:{status:string; captured_at:string|null}[] };
const LIVE_ORDER_SELECT='id,invoice_number,user_id,checkout_firebase_uid,customer_name,customer_email,customer_phone,customer_state,subtotal_paise,discount_paise,tax_paise,total_paise,refunded_paise,payment_status,fulfillment_status,payment_method,razorpay_order_id,razorpay_payment_id,coupon_code,terms_accepted_at,created_at,updated_at,order_items(product_id,title,price_paise),entitlements(product_id,revoked),payments(status,captured_at)';
function asCommerceOrder(o:LiveOrderRow):CommerceOrder {
  const status:CommerceOrder['status']=o.payment_status==='captured'?'paid':o.payment_status==='authorized'?'processing':o.payment_status==='refunded'?'refunded':o.payment_status==='partially_refunded'?'partially_refunded':o.payment_status==='failed'?'failed':o.payment_status==='cancelled'?'cancelled':'pending';
  const items=(o.order_items||[]).map(i=>({itemId:i.product_id,itemType:'product' as const,title:i.title,unitPricePaise:Number(i.price_paise),regularPricePaise:Number(i.price_paise),quantity:1}));
  const entitlements=o.entitlements||[];
  let fulfillmentStatus:CommerceOrder['fulfillmentStatus']='pending';
  if(entitlements.length&&entitlements.every(e=>e.revoked))fulfillmentStatus='revoked';
  else if(status==='paid'&&items.length&&items.every(i=>entitlements.some(e=>e.product_id===i.itemId&&!e.revoked)))fulfillmentStatus='fulfilled';
  else if(o.fulfillment_status==='failed'||o.fulfillment_status==='processing'||o.fulfillment_status==='revoked')fulfillmentStatus=o.fulfillment_status;
  const subtotalPaise=Number(o.subtotal_paise),discountPaise=Number(o.discount_paise),taxPaise=Number(o.tax_paise);
  const paidAt=(o.payments||[]).find(p=>p.status==='captured'&&p.captured_at)?.captured_at||null;
  return {id:o.id,invoiceNumber:o.invoice_number,userId:o.checkout_firebase_uid||o.user_id||'',isGuest:!(o.checkout_firebase_uid||o.user_id),customerName:o.customer_name,customerEmail:o.customer_email,customerPhone:o.customer_phone||'',customerState:o.customer_state||undefined,items,subtotalPaise,discountPaise,taxPaise,taxRatePercent:subtotalPaise>discountPaise?taxPaise/(subtotalPaise-discountPaise)*100:0,totalPaise:Number(o.total_paise),refundedPaise:Number(o.refunded_paise||0),currency:'INR',appliedCoupon:o.coupon_code||undefined,razorpayOrderId:o.razorpay_order_id||'',razorpayPaymentId:o.razorpay_payment_id||undefined,paymentMethod:o.payment_method||undefined,paymentMode:'live',status,fulfillmentStatus,termsAcceptedAt:o.terms_accepted_at||'',createdAt:o.created_at,updatedAt:o.updated_at,paidAt};
}
async function handleLiveAdminOrders(env:Env,url:URL,json:Json):Promise<Response> {
  const headers={'Cache-Control':'no-store'};
  const invoice=/^\/api\/admin\/orders\/(ORD-[a-f0-9]{32})\/invoice$/.exec(url.pathname);
  const query='orders?mode=eq.live&select='+LIVE_ORDER_SELECT+'&order=created_at.desc'+(invoice?'&id=eq.'+encodeURIComponent(invoice[1])+'&limit=1':'&limit=500');
  const r=await supabaseRest<LiveOrderRow[]>(env,query);
  if(!r.ok||!Array.isArray(r.data))return json({ok:false,error:'Could not load live orders from database. Retry shortly.'},502,headers);
  const orders=r.data.map(asCommerceOrder);
  if(invoice){
    const o=orders[0];
    if(!o||!['paid','partially_refunded','refunded'].includes(o.status))return json({ok:false,error:'Receipt not available until payment is captured.'},404,headers);
    const receipt:InvoiceRecord={id:o.invoiceNumber,invoiceNumber:o.invoiceNumber,orderId:o.id,userId:o.userId,customerName:o.customerName,customerEmail:o.customerEmail,customerPhone:o.customerPhone,merchantName:'NEToday Store',merchantLegalLine:'BorokFy Technologies · shop.netoday.in',merchantSupportEmail:'info@netoday.in',merchantGstin:null,subtotalPaise:o.subtotalPaise,discountPaise:o.discountPaise,taxPaise:o.taxPaise,taxRatePercent:o.taxRatePercent,totalPaise:o.totalPaise,currency:'INR',paymentReference:o.razorpayPaymentId||(o.totalPaise===0?'Free order':undefined),lineItems:o.items,status:o.status==='refunded'?'refunded':o.status==='partially_refunded'?'partially_refunded':'issued',issuedAt:o.paidAt||o.updatedAt};
    return json({ok:true,invoice:receipt},200,headers);
  }
  if(url.pathname.endsWith('/export')){
    const cell=(value:unknown)=>{let s=String(value??'');if(/^[=+@\-\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
    const rows=[['Order ID','Invoice','Customer','Email','Mobile','Products','Payment status','Fulfillment','Amount INR','Refunded INR','Payment ID','Created at'],...orders.map(o=>[o.id,o.invoiceNumber,o.customerName,o.customerEmail,o.customerPhone,o.items.map(i=>i.title).join('; '),o.status,o.fulfillmentStatus,(o.totalPaise/100).toFixed(2),(o.refundedPaise/100).toFixed(2),o.razorpayPaymentId||'',o.createdAt])];
    return new Response(rows.map(row=>row.map(cell).join(',')).join('\r\n'),{headers:{...headers,'Content-Type':'text/csv; charset=utf-8'}});
  }
  const search=(url.searchParams.get('search')||'').trim().toLowerCase().slice(0,200),status=url.searchParams.get('status')||'all';
  const filtered=orders.filter(o=>(status==='all'||o.status===status)&&(!search||[o.id,o.invoiceNumber,o.customerName,o.customerEmail,o.customerPhone,o.razorpayOrderId,o.razorpayPaymentId,...o.items.map(i=>i.title)].some(v=>String(v||'').toLowerCase().includes(search))));
  const refundsRes=await supabaseRest<Row[]>(env,'refunds?mode=eq.live&select=id,order_id,razorpay_refund_id,amount_paise,reason,refund_reason,status,revoke_access,initiated_by_email,created_at&order=created_at.desc&limit=100');
  const refunds=(refundsRes.data||[]).map(r=>({id:String(r.id),orderId:String(r.order_id),razorpayRefundId:r.razorpay_refund_id||undefined,amountPaise:Number(r.amount_paise||0),reason:String(r.refund_reason||r.reason||''),status:r.status==='processed'?'processed':r.status==='failed'?'failed':'requested',revokeAccess:r.revoke_access===true,initiatedByEmail:String(r.initiated_by_email||''),mode:'live',createdAt:r.created_at,updatedAt:r.created_at}));
  return json({ok:true,orders:filtered,refunds,invoices:[],auditLogs:[],limited:r.data.length===500,refundError:refundsRes.ok?undefined:'Refund ledger unavailable. Retry shortly.'},200,headers);
}


// Read-only production exam ledger; editing and publication require the dedicated CBT workflow.
const examReadPaths = new Set(['categories','subjects','patterns','series','tests','schedules','entitlements','questions','analytics']);
const examRows = (v:unknown):Row[] => Array.isArray(v)?v as Row[]:[];
const examOne = (v:unknown):Row => Array.isArray(v)?(v[0]||{}) as Row:v&&typeof v==='object'?v as Row:{};
const examCamel = (v:Row):Row => Object.fromEntries(Object.entries(v).map(([k,x])=>[k.replace(/_([a-z])/g,(_,c:string)=>c.toUpperCase()),x]));
async function examRead(env:Env, url:URL, json:Json):Promise<Response>{
  const kind=url.pathname.split('/').pop()||'';
  const noCache={'Cache-Control':'no-store'};
  const out=(x:unknown)=>json(x,200,noCache);
  const read=async (q:string):Promise<Row[]>=>{const r=await supabaseRest<Row[]>(env,q);if(!r.ok||!r.data)throw new Error('Exam database read failed.');return r.data;};
  const base='?deleted_at=is.null&order=created_at.desc&limit=1000';
  if(kind==='categories')return out({ok:true,categories:(await read('exam_categories'+base)).map(examCamel)});
  if(kind==='subjects')return out({ok:true,subjects:(await read('subjects'+base)).map(examCamel),topics:(await read('topics'+base)).map(examCamel)});
  if(kind==='patterns')return out({ok:true,patterns:(await read('exam_patterns'+base)).map(examCamel)});
  if(kind==='series')return out({ok:true,series:(await read('test_series'+base)).map(examCamel)});
  if(kind==='schedules')return out({ok:true,schedules:(await read('scheduled_publications?order=created_at.desc&limit=1000')).map(examCamel)});
  if(kind==='entitlements')return out({ok:true,entitlements:(await read('exam_entitlements?order=created_at.desc&limit=1000')).map(examCamel)});
  if(kind==='tests'){
    const rows=await read('mock_tests'+base+'&select=*,exam_categories(name),mock_test_questions(*),mock_test_sections(*)');
    const tests=rows.map(r=>{const {examCategories,mockTestQuestions,mockTestSections,...test}=examCamel(r); const refs=examRows(mockTestQuestions).map(examCamel).sort((a,b)=>Number(a.displayOrder)-Number(b.displayOrder));const sections=examRows(mockTestSections).map(examCamel).sort((a,b)=>Number(a.displayOrder)-Number(b.displayOrder)); return {...test,examCategoryName:String(examOne(examCategories).name||r.exam_category||''),verificationStatus:r.workflow_status,questionRefs:refs,sections,questionCount:refs.length,allowBackNavigation:true,sectionTimingEnabled:false}; });
    return out({ok:true,tests});
  }
  if(kind==='questions'){
    const q=url.searchParams, page=Math.max(1,Math.floor(Number(q.get('page'))||1)), size=Math.min(100,Math.max(1,Math.floor(Number(q.get('pageSize'))||25)));
    const filter=['deleted_at=is.null']; if(q.get('includeDeleted')==='true')filter.length=0;
    for(const [param,col] of [['examCategoryId','exam_category_id'],['difficulty','difficulty'],['status','verification_status']]){const v=q.get(param);if(v&&v!=='all'&&safeId(v))filter.push(col+'=eq.'+encodeURIComponent(v));}
    // Load a bounded editable question bank. Return explicit error rather than silently truncating.
    const rows=await read('question_bank?'+filter.concat(['select=*,subjects(name),topics(name),question_options(*),question_verifications(*)','order=created_at.desc,id.asc','limit=1000']).join('&'));
    if(rows.length===1000)return json({ok:false,error:'Question bank exceeds this initial reader limit; narrow filters.'},422,noCache);
    const term=(q.get('search')||'').trim().toLowerCase();
    const items=rows.map<Row>(r=>{const {subjects,topics,questionOptions,questionVerifications,...question}=examCamel(r);const v=examOne(questionVerifications);return {...question,subjectName:String(examOne(subjects).name||''),topicName:String(examOne(topics).name||''),options:examRows(questionOptions).map(o=>({id:o.id,index:o.option_index,text:o.option_text,imageUrl:o.option_image_url,isCorrect:o.is_correct})).sort((a,b)=>Number(a.index)-Number(b.index)),answerVerified:Boolean(v.answer_verified),explanationVerified:Boolean(v.explanation_verified),sourceVerified:Boolean(v.source_verified),factualReviewByHuman:Boolean(v.factual_review_by_human),verifiedByEmail:v.reviewer_email};}).filter(r=>!term||[r.questionText,r.questionCode,r.subjectName,r.topicName,...(Array.isArray(r.tags)?r.tags:[])].some(v=>String(v||'').toLowerCase().includes(term)));
    return out({ok:true,items:items.slice((page-1)*size,page*size),total:items.length,page,pageSize:size,totalPages:Math.max(1,Math.ceil(items.length/size))});
  }
  if(kind==='analytics'){
    const [c,p,q,t,a]=await Promise.all([read('exam_categories?deleted_at=is.null&select=id&limit=1000'),read('exam_patterns?deleted_at=is.null&select=id&limit=1000'),read('question_bank?deleted_at=is.null&select=verification_status,difficulty,times_served,times_correct,subjects(name)&limit=1000'),read('mock_tests?deleted_at=is.null&select=workflow_status&limit=1000'),read('exam_attempts?select=status&limit=1000')]);
    const complete=a.filter(x=>x.status==='submitted'||x.status==='auto_submitted').length;
    return out({ok:true,analytics:{totalCategories:c.length,totalPatterns:p.length,totalQuestions:q.length,verifiedQuestions:q.filter(x=>['verified','published'].includes(String(x.verification_status))).length,pendingQuestions:q.filter(x=>x.verification_status==='pending_review').length,totalTests:t.length,publishedTests:t.filter(x=>x.workflow_status==='published').length,totalAttempts:a.length,completedAttempts:complete,completionRate:a.length?100*complete/a.length:0,averageScore:0,difficultyStats:[],subjectStats:[]}});
  }
  return json({ok:false,error:'Unknown examination read route.'},404,noCache);
}


// Mock-test approval is separate from factual approval of individual questions.
// Only a verified Super Admin may approve the test; never auto-publish or change answer keys.
async function verifyLiveMockTest(request:Request,env:Env,id:string,json:Json,actor:Actor):Promise<Response>{
  const headers={'Cache-Control':'no-store'};
  const fail=(error:string,status=400)=>json({ok:false,error},status,headers);
  if(!safeId(id))return fail('Invalid mock test ID.');
  const body=await request.json().catch(()=>null) as {action?:unknown;notes?:unknown}|null;
  if(!body||typeof body.action!=='string')return fail('A mock test action is required.');
  if(body.action==='publish')return fail('Test publication is unavailable until the production student attempt and scoring routes are ready. Verified data remains saved.',409);
  if(body.action!=='verify'&&body.action!=='approve')return fail('This production action is not implemented.',400);
  const filter='id=eq.'+encodeURIComponent(id)+'&deleted_at=is.null';
  const found=await supabaseRest<Row[]>(env,'mock_tests?'+filter+'&select=id,title,workflow_status,reviewer_notes,updated_at&limit=1');
  if(!found.ok)return fail('Could not load the mock test.',502);
  const test=found.data?.[0];
  if(!test)return fail('Mock test not found.',404);
  if(test.workflow_status==='published')return fail('Published tests must not be changed by Verify.',409);
  const refs=await supabaseRest<Row[]>(env,'mock_test_questions?mock_test_id=eq.'+encodeURIComponent(id)+'&select=question_id,question_bank(id,question_type,question_text,question_image_url,passage_text,numerical_answer,verification_status,deleted_at,question_options(option_index,option_text,option_image_url,is_correct))&limit=1000');
  if(!refs.ok||!refs.data)return fail('Could not validate the linked questions.',502);
  if(!refs.data.length)return fail('Add at least one question before verifying.');
  if(refs.data.length>=1000)return fail('Test contains too many questions to verify safely.');
  const invalid=refs.data.filter(ref=>{
    const q=examOne(ref.question_bank);
    if(!q.id||q.deleted_at||q.verification_status==='rejected'||String(q.question_text||'').trim().length<3)return true;
    if(q.question_type==='numerical')return q.numerical_answer===null||q.numerical_answer===undefined||!Number.isFinite(Number(q.numerical_answer));
    const options=examRows(q.question_options), correct=options.filter(o=>o.is_correct===true).length;
    if(options.length<2||new Set(options.map(o=>o.option_index)).size!==options.length||options.some(o=>!String(o.option_text||'').trim()&&!o.option_image_url))return true;
    return q.question_type==='multiple_mcq'?correct<1:correct!==1;
  });
  if(invalid.length)return fail(String(invalid.length)+' linked question(s) have missing, invalid or rejected content. Correct them before verifying.',409);
  if(test.workflow_status==='verified')return json({ok:true,test:{...examCamel(test),verificationStatus:'verified'},questionCount:refs.data.length},200,headers);
  if(!['draft','pending_review','rejected'].includes(String(test.workflow_status)))return fail('Mock test is not in a verifiable state.',409);
  const reviewSample=typeof body.notes==='string'?body.notes.trim().slice(0,600):'';
  const notes=[String(test.reviewer_notes||'').trim(),reviewSample,'Test-level approval by Super Admin; linked question structure checked. Individual factual-review statuses remain unchanged.'].filter(Boolean).join('\n').slice(-3000);
  const saved=await supabaseRest<Row[]>(env,'mock_tests?'+filter+'&workflow_status=eq.'+encodeURIComponent(String(test.workflow_status))+'&updated_at=eq.'+encodeURIComponent(String(test.updated_at)),{method:'PATCH',body:JSON.stringify({workflow_status:'verified',reviewer_notes:notes,updated_at:new Date().toISOString()})});
  if(!saved.ok)return fail('Could not save the verified status.',502);
  if(!saved.data?.[0])return fail('Mock test changed while verification was in progress. Refresh and try again.',409);
  await log(env,actor,'MOCK_TEST_VERIFY',id,'Verified test structure with '+refs.data.length+' linked questions; no question-level factual approval or publication was applied.');
  return json({ok:true,test:{...examCamel(saved.data[0]),verificationStatus:'verified'},questionCount:refs.data.length},200,headers);
}

export async function handleStoreAdmin(request:Request,env:Env,url:URL,json:Json):Promise<Response|null> {
  const path=url.pathname, method=request.method.toUpperCase();
  const categoryRoute=path==='/api/admin/categories'||path.startsWith('/api/admin/categories/');
  const staffRoute=path==='/api/admin/staff'||path==='/api/admin/rbac/matrix'||path==='/api/admin/security/logs';
  const me=path==='/api/auth/me'&&method==='GET';
  const gatewayRoute=(env.STORE_MODE||'demo').toLowerCase()==='live'&&(path==='/api/admin/payments/settings'||path==='/api/admin/payments/test-connection');
  const orderRoute=(env.STORE_MODE||'demo').toLowerCase()==='live'&&(path==='/api/admin/orders'||path==='/api/admin/orders/export'||/^\/api\/admin\/orders\/ORD-[a-f0-9]{32}\/invoice$/.test(path));
  const examRoute=method==='GET'&&(env.STORE_MODE||'demo').toLowerCase()==='live'&&path.startsWith('/api/admin/exams/')&&examReadPaths.has(path.split('/').pop()||'');
  const mockTestAction=(env.STORE_MODE||'demo').toLowerCase()==='live'?path.match(/^\/api\/admin\/exams\/tests\/([a-zA-Z0-9_-]{1,80})\/action$/):null;
  const productRoute=productAdminRoute(path);
  const mediaRoute=mediaAdminRoute(path);
  const cmsRoute=cmsAdminRoute(path);
  if (!categoryRoute&&!staffRoute&&!me&&!productRoute&&!mediaRoute&&!cmsRoute&&!gatewayRoute&&!orderRoute&&!examRoute&&!mockTestAction) return null;
  if (!isSupabaseConfigured(env)) return json({ok:false,error:'Database connection unavailable.'},503);
  const actor=await actorFor(request,env);
  if (!actor) return json({ok:false,error:'Sign in with your verified account.'},401);
  if(mockTestAction){
    if(actor.role!=='super_admin')return json({ok:false,error:'Super Admin access required.'},403,{'Cache-Control':'no-store'});
    if(method!=='POST')return json({ok:false,error:'Method not allowed.'},405,{'Cache-Control':'no-store'});
    try{return await verifyLiveMockTest(request,env,mockTestAction[1],json,actor);}catch{return json({ok:false,error:'Could not complete mock test verification.'},502,{'Cache-Control':'no-store'});}
  }
  if(examRoute){
    if(actor.role!=='super_admin')return json({ok:false,error:'Super Admin access required.'},403,{'Cache-Control':'no-store'});
    try{return await examRead(env,url,json);}catch{return json({ok:false,error:'Could not load live examination data.'},502,{'Cache-Control':'no-store'});}
  }
  if(orderRoute){
    if(actor.role!=='super_admin')return json({ok:false,error:'Super Admin access required.'},403,{'Cache-Control':'no-store'});
    if(method!=='GET')return json({ok:false,error:'Method not allowed.'},405);
    try{return await handleLiveAdminOrders(env,url,json);}catch{return json({ok:false,error:'Could not load live orders. Retry shortly.'},502,{'Cache-Control':'no-store'});}
  }
  if(gatewayRoute){
    if(actor.role!=='super_admin')return json({ok:false,error:'Super Admin access required.'},403);
    if(path.endsWith('/test-connection')&&method==='POST')return testLiveGateway(env,json);
    if(path.endsWith('/settings')&&method==='GET')return json(gatewaySettings(env));
    return json({ok:false,error:'Live gateway configuration is managed via encrypted Worker secrets.'},409);
  }

  if(cmsRoute) return actor.role==='super_admin'?handleCmsAdmin(request,env,url,json,actor.email):json({ok:false,error:'Super Admin access required.'},403);
  if (mediaRoute) return handleMediaAdmin(request,env,url,json,actor);
  if (productRoute) return handleProductAdmin(request,env,url,json,actor);
  if (me) return json({ok:true,user:{id:actor.id,email:actor.email,emailConfirmed:actor.emailConfirmed,role:actor.role,permissions:actor.permissions}});
  if (staffRoute && actor.role!=='super_admin') return json({ok:false,error:'Super Admin access required.'},403);
  if(categoryRoute){
    if(!has(actor,'products.write')||!has(actor,'view')) return json({ok:false,error:'Category management permission required.'},403);
    let cats:ExtendedCategoryRecord[];
    const get=await supabaseRest<Row[]>(env,'categories?select=*&order=display_order.asc');
    if(!get.ok||!get.data) return json({ok:false,error:'Could not load categories from database.'},502);
    cats=get.data.map(asCategory);
    if(path==='/api/admin/categories'&&method==='GET'){
      const p=await supabaseRest<{category_id:string}[]>(env,'products?deleted_at=is.null&select=category_id');
      if(!p.ok) return json({ok:false,error:'Could not load category product counts.'},502);
      const count=new Map<string,number>(); for(const row of p.data||[]) count.set(row.category_id,(count.get(row.category_id)||0)+1);
      return json({ok:true,categories:cats.map(c=>({...c,productCount:count.get(c.id)||0}))});
    }
    const body=await request.json().catch(()=>null) as Record<string,unknown>|null;
    if(!body||typeof body!=='object'||Array.isArray(body)) return json({ok:false,error:'Invalid request.'},400);
    if(path==='/api/admin/categories/reorder'&&method==='POST'){
      if(!has(actor,'edit')) return json({ok:false,error:'Edit permission required.'},403);
      const ids=body.orderedIds;
      if(!Array.isArray(ids)||!ids.length||ids.length>500||new Set(ids).size!==ids.length||
         !ids.every(id=>typeof id==='string'&&safeId(id)&&cats.some(c=>c.id===id&&!c.deletedAt))) return json({ok:false,error:'Invalid category order.'},400);
      const result=await supabaseRpc(env,'store_reorder_categories',{category_ids:ids});
      if(!result.ok) return json({ok:false,error:'Could not save category order.'},502);
      await log(env,actor,'CATEGORY_REORDERED','categories','Updated category order');
      return json({ok:true});
    }
    const match=path.match(/^\/api\/admin\/categories\/([^/]+)(\/action)?$/);
    const creating=path==='/api/admin/categories'&&method==='POST';
    if(!creating&&(!match||!safeId(match[1]))) return json({ok:false,error:'Category route not found.'},404);
    const id=creating?'cat-'+crypto.randomUUID():match![1], previous=cats.find(c=>c.id===id);
    if(!creating&&!previous) return json({ok:false,error:'Category not found.'},404);
    let data:Row, action:string;
    if(creating||(!match?.[2]&&method==='PUT')){
      if(!has(actor,creating?'add':'edit')) return json({ok:false,error:'Category add/edit permission required.'},403);
      if(previous?.deletedAt) return json({ok:false,error:'Restore this category before editing.'},409);
      const valid=validateCategoryPayload(body,creating?undefined:id);
      if(!valid.ok) return json({ok:false,error:valid.error},400);
      const d=valid.data;
      if(d.parentId&&(!cats.some(c=>c.id===d.parentId&&!c.deletedAt)||wouldCreateCategoryCycle(cats,id,d.parentId))) return json({ok:false,error:'Invalid parent category.'},400);
      if(cats.some(c=>c.slug===d.slug&&c.id!==id)) return json({ok:false,error:'Category slug already exists.'},409);
      data=writePayload(d,d.order??previous?.order??(Math.max(0,...cats.map(c=>c.order))+1));
      if(creating) data.id=id;
      action=creating?'CATEGORY_CREATED':'CATEGORY_UPDATED';
    }else if(match?.[2]&&method==='POST'){
      const what=body.action;
      const perm=what==='delete'?'delete':what==='restore'?'restore':'edit';
      if(!has(actor,perm)) return json({ok:false,error:'Category action permission required.'},403);
      if(what==='delete'){
        const [products,children,links]=await Promise.all([
          supabaseRest<Row[]>(env,'products?deleted_at=is.null&category_id=eq.'+encodeURIComponent(id)+'&select=id&limit=1'),
          supabaseRest<Row[]>(env,'categories?deleted_at=is.null&parent_id=eq.'+encodeURIComponent(id)+'&select=id&limit=1'),
          supabaseRest<Row[]>(env,'product_categories?category_id=eq.'+encodeURIComponent(id)+'&select=product_id&limit=1')
        ]);
        if(!products.ok||!children.ok||!links.ok) return json({ok:false,error:'Could not verify category dependencies.'},502);
        if(products.data?.length||children.data?.length||links.data?.length) return json({ok:false,error:'Move linked products and subcategories before deleting.'},409);
        data={deleted_at:new Date().toISOString(),status:'archived'};
      }else if(what==='restore'){
        if(previous?.parentId&&!cats.some(c=>c.id===previous.parentId&&!c.deletedAt)) return json({ok:false,error:'Restore the parent category first.'},409);
        data={deleted_at:null,status:'active'};
      }else if(what==='toggle-visibility'||what==='toggle-featured'){
        if(previous?.deletedAt) return json({ok:false,error:'Restore the category first.'},409);
        data=what==='toggle-visibility'?{status:previous?.status==='active'?'disabled':'active'}:{featured:!previous?.featured};
      }else return json({ok:false,error:'Unknown category action.'},400);
      data.updated_at=new Date().toISOString(); action='CATEGORY_'+String(what).toUpperCase().replace(/-/g,'_');
    }else return json({ok:false,error:'Method not allowed.'},405);
    const saved=await supabaseRest<Row[]>(env,creating?'categories':'categories?id=eq.'+encodeURIComponent(id),
      {method:creating?'POST':'PATCH',body:JSON.stringify(data)});
    if(!saved.ok||!saved.data?.[0]) return json({ok:false,error:saved.status===409?'Category slug or relation conflicts.':'Could not save category to database.'},saved.status===409?409:502);
    await log(env,actor,action,id,String(saved.data[0].name||''));
    return json({ok:true,category:asCategory(saved.data[0])},creating?201:200);
  }
  if(path==='/api/admin/rbac/matrix'){
    if(method==='GET'){
      const matrix=await readMatrix(env); return matrix?json({ok:true,permissions:ALL_PERMISSIONS,roleMatrix:matrix}):json({ok:false,error:'Could not load role permissions.'},502);
    }
    if(method==='PUT'){
      const body=await request.json().catch(()=>null) as {roleMatrix?:unknown}|null;
      const matrix=sanitizeMatrix(body?.roleMatrix); if(!matrix) return json({ok:false,error:'Invalid permission matrix.'},400);
      const saved=await supabaseRest(env,'store_staff_permissions?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({id:'default',matrix,updated_at:new Date().toISOString()})});
      if(!saved.ok) return json({ok:false,error:'Could not save permission matrix.'},502);
      await log(env,actor,'STAFF_PERMISSIONS_UPDATED','roles','Updated role permissions');
      return json({ok:true,roleMatrix:matrix});
    }
  }
  if(path==='/api/admin/security/logs'&&method==='GET'){
    const result=await supabaseRest<Row[]>(env,'security_login_logs?order=created_at.desc&limit=100');
    return result.ok?json({ok:true,logs:(result.data||[]).map(r=>({id:r.id,actorEmail:r.actor_email,actorRole:r.actor_role,eventType:r.event_type,details:r.details,success:r.success,createdAt:r.created_at}))}):json({ok:false,error:'Could not load audit activity.'},502);
  }
  if(path==='/api/admin/staff'){
    if(method==='GET'){
      const rows=await supabaseRest<StaffRow[]>(env,'store_staff_members?order=created_at.desc');
      return rows.ok?json({ok:true,staff:(rows.data||[]).map(asStaff)}):json({ok:false,error:'Could not load staff.'},502);
    }
    if(method==='POST'||method==='PATCH'){
      const b=await request.json().catch(()=>null) as {email?:unknown;name?:unknown;role?:unknown;status?:unknown}|null;
      const email=typeof b?.email==='string'?b.email.trim().toLowerCase():'';
      if(!/^[a-z0-9.!#$&'+=^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)||email.length>160||email===OWNER_EMAIL||email===actor.email.toLowerCase()) return json({ok:false,error:'Provide a valid staff email; the owner account is locked.'},400);
      const role=typeof b?.role==='string'&&STAFF_ROLES.includes(b.role)?b.role:null;
      const name=typeof b?.name==='string'?b.name.trim().slice(0,120):'';
      let patch:Row;
      if(method==='POST'){
        if(!name||!role)return json({ok:false,error:'Name and staff role are required.'},400);
        patch={email,display_name:name,role,status:'active'};
      }else{
        patch={}; if(role)patch.role=role; if(name)patch.display_name=name;
        if(b?.status==='active'||b?.status==='disabled')patch.status=b.status;
        if(!Object.keys(patch).length)return json({ok:false,error:'No valid staff changes.'},400);
      }
      patch.updated_at=new Date().toISOString();
      const saved=await supabaseRest<StaffRow[]>(env,method==='POST'?'store_staff_members':'store_staff_members?'+staffFilter(email),{method,body:JSON.stringify(patch)});
      if(!saved.ok||!saved.data?.[0])return json({ok:false,error:saved.status===409?'Staff email already exists.':'Could not save staff member.'},saved.status===409?409:502);
      await log(env,actor,method==='POST'?'STAFF_ADDED':'STAFF_UPDATED',email,'Role: '+saved.data[0].role+'; status: '+saved.data[0].status);
      return json({ok:true,staff:asStaff(saved.data[0])},method==='POST'?201:200);
    }
  }
  return json({ok:false,error:'Method not allowed.'},405);
}
