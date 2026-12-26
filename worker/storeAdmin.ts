/** Production category management and owner-controlled Firebase staff access.
 * Only these routes accept Firebase identities; other Worker APIs retain their
 * existing authentication until their individual authorization is integrated.
 */
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { ALL_PERMISSIONS, DEFAULT_ROLE_MATRIX, type PermissionKey, type RoleMatrix } from '../src/shared/siteBuilder.ts';
import { validateCategoryPayload, wouldCreateCategoryCycle, type ExtendedCategoryRecord } from '../src/shared/productCatalog.ts';
import { isSupabaseConfigured, supabaseRest, verifySupabaseUser, supabaseRpc } from './supabase.ts';
import {parseCsvRows,validateBulkImportRows,computeQuestionContentHash,sanitizeExamUrl} from '../src/shared/examEngine.ts';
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

// Live question management: only the authenticated Super Admin may write.
function normalizeQuestion(input:Row):Row {
  const q={...input};
  const clean=(v:unknown)=>String(v??'').trim();
  const num=(v:unknown,def:number,min:number,max:number)=>{const n=v===undefined||v===null||v===''?def:Number(v);if(!Number.isFinite(n)||n<min||n>max)throw new Error('Invalid marks or numerical value.');return n;};
  q.examCategoryId=clean(q.examCategoryId);q.subjectName=clean(q.subjectName)||'General Knowledge';q.topicName=clean(q.topicName);
  q.questionText=clean(q.questionText);q.questionType=clean(q.questionType)||'single_mcq';
  if(!safeId(String(q.examCategoryId))||String(q.questionText).length<3||String(q.questionText).length>5000||String(q.subjectName).length<2||String(q.subjectName).length>120||String(q.topicName).length>140)throw new Error('Choose a category and enter a valid question, subject and topic.');
  if(!['single_mcq','multiple_mcq','numerical','passage','image_mcq'].includes(String(q.questionType)))throw new Error('Invalid question type.');
  q.difficulty=clean(q.difficulty)||'medium';if(!['easy','medium','hard'].includes(String(q.difficulty)))throw new Error('Invalid difficulty.');
  q.positiveMarks=num(q.positiveMarks,1,0.01,9999);q.negativeMarks=num(q.negativeMarks,0.25,0,9999);q.numericalTolerance=num(q.numericalTolerance,0,0,9999);
  if(q.examYear!==undefined&&q.examYear!==null&&q.examYear!==''){q.examYear=num(q.examYear,0,1990,2100);if(!Number.isInteger(q.examYear))throw new Error('Invalid exam year.');}else q.examYear=null;
  const url=(v:unknown)=>{const s=clean(v);if(!s)return undefined;const u=sanitizeExamUrl(s);if(!u)throw new Error('Invalid image URL.');return u;};
  q.questionImageUrl=url(q.questionImageUrl);q.language=clean(q.language)||'English';q.explanation=clean(q.explanation);q.sourceReference=clean(q.sourceReference);q.tags=Array.isArray(q.tags)?q.tags.map(clean).filter(Boolean).slice(0,12):[];
  if(q.sourcePublicationDate&&!/^\d{4}-\d{2}-\d{2}$/.test(String(q.sourcePublicationDate)))throw new Error('Source date must be YYYY-MM-DD.');
  let opts:Row[]=[];
  if(q.questionType==='numerical'){if(q.numericalAnswer===undefined||q.numericalAnswer===null||q.numericalAnswer==='')throw new Error('Enter the numerical answer.');q.numericalAnswer=num(q.numericalAnswer,0,-999999999999,999999999999);}
  else {q.numericalAnswer=null;if(!Array.isArray(q.options))throw new Error('Answer options are required.');opts=q.options.map((o:unknown)=>{if(!o||typeof o!=='object')throw new Error('Invalid option.');const x=o as Row;return {text:clean(x.text),imageUrl:url(x.imageUrl),isCorrect:x.isCorrect===true};});if(opts.length<2||opts.length>10||opts.some(o=>!o.text&&!o.imageUrl))throw new Error('Enter all 2–10 answer options.');const correct=opts.filter(o=>o.isCorrect).length;if(correct<1||(q.questionType!=='multiple_mcq'&&correct!==1))throw new Error('Select a valid correct answer.');}
  q.options=opts;q.contentHash=computeQuestionContentHash(String(q.questionText),opts.map(o=>String(o.text||o.imageUrl||'')),q.numericalAnswer as number|null);q.verificationStatus=q.verificationStatus==='draft'?'draft':'pending_review';return q;
}
async function manageLiveQuestions(request:Request,env:Env,url:URL,json:Json,actor:Actor):Promise<Response>{
 const headers={'Cache-Control':'no-store'};const fail=(error:string,status=400)=>json({ok:false,error},status,headers);
 const method=request.method.toUpperCase(),slug=url.pathname.split('/').slice(5),id=slug[0]||null;
 if(slug[1]==='rescore')return fail('Historical results are preserved. Audited production rescoring is not enabled.',409);
 const body=await request.json().catch(()=>null) as Row|null;if(!body||typeof body!=='object'||Array.isArray(body))return fail('Invalid request.');
 const write=async(action:string,target:string|null,rows:Row[])=>{const res=await supabaseRpc(env,'netoday_question_manage_v1',{p_action:action,p_id:target,p_rows:rows,p_actor_email:actor.email,p_actor_role:actor.role});if(!res.ok)return {ok:false,error:'Database could not save the question. Check field values and retry.'};return examOne(res.data);};
 if(id&&(id==='import-preview'||id==='import-commit')){
  if(method!=='POST')return fail('Method not allowed.',405);
  const data=typeof body.data==='string'?body.data:'';if(!data.trim()||data.length>2000000||!safeId(String(body.examCategoryId||'')))return fail('Choose a category and supply a valid import file (maximum 2 MB).');
  let rows:Row[];try{const parsed=body.format==='csv'?parseCsvRows(data.replace(/^\uFEFF/,'')):body.format==='json'?JSON.parse(data):null;if(!Array.isArray(parsed)||!parsed.length||parsed.length>500||parsed.some(r=>!r||typeof r!=='object'||Array.isArray(r)))return fail('Import 1–500 question objects in CSV or JSON format.');rows=parsed;}catch{return fail('Invalid CSV or JSON.');}
  const cat=await supabaseRest<Row[]>(env,'exam_categories?id=eq.'+encodeURIComponent(String(body.examCategoryId))+'&deleted_at=is.null&select=id&limit=1');if(!cat.ok||!cat.data?.length)return fail('Exam category is unavailable.');
  const hashes=new Set<string>();for(let offset=0;offset<20000;offset+=1000){const data=await supabaseRest<Row[]>(env,'question_bank?deleted_at=is.null&select=content_hash&order=id.asc&limit=1000&offset='+offset);if(!data.ok||!data.data)return fail('Could not check question duplicates.',502);for(const q of data.data)hashes.add(String(q.content_hash));if(data.data.length<1000)break;if(offset===19000)return fail('Question bank is too large for this import preview.');}
  const targetStatus=body.targetStatus==='draft'?'draft':'pending_review';
  const normalizedRows=rows.map(r=>{const o={...r,exam_category_id:String(body.examCategoryId)} as Row;const type=String(o.question_type??o.type??'single_mcq').trim().toLowerCase();if(type!=='numerical'){
   const opts=Array.isArray(o.options)?o.options:Array.from({length:10},(_,i)=>o['option_'+String.fromCharCode(97+i)]??o[String.fromCharCode(97+i)]??o['option'+String.fromCharCode(97+i)]??'');
   let last=-1;opts.forEach((x:unknown,i:number)=>{if(typeof x==='string'?Boolean(x.trim()):Boolean(x&&typeof x==='object'&&String((x as Row).text??'').trim()))last=i;});const trimmed=opts.slice(0,last+1);
   if(trimmed.some((x:unknown)=>typeof x==='string'?!x.trim():!x||typeof x!=='object'||!String((x as Row).text??'').trim()))o.__invalid='Options must be consecutive, with no blank gaps.';
   o.options=trimmed;const answer=o.correct_answer??o.answer_index??o.answer??o.correct;if(answer===undefined&&trimmed.some((x:unknown)=>x&&typeof x==='object'&&(x as Row).isCorrect===true))o.correct_answer=trimmed.map((x:unknown,i:number)=>x&&typeof x==='object'&&(x as Row).isCorrect===true?String.fromCharCode(65+i):'').filter(Boolean).join(',');
   const ans=String(o.correct_answer??answer??'').trim().toUpperCase();if(!ans.split(/[,;|/\s]+/).every(v=>/^[A-J]$/.test(v)&&v.charCodeAt(0)-65<trimmed.length))o.__invalid='Use explicit A–J letters for the correct answer.';
   }return o;});
  const preview=validateBulkImportRows(normalizedRows,hashes,String(body.examCategoryId),String(body.subjectId||''),String(body.subjectName||'General Knowledge'),targetStatus).map(p=>{try{if(p.raw.__invalid)throw new Error(String(p.raw.__invalid));if(p.normalized)normalizeQuestion(p.normalized as unknown as Row);return p;}catch(e){return {...p,status:'error' as const,errors:[...p.errors,e instanceof Error?e.message:'Invalid question.'],normalized:undefined};}});
  const summary={totalRows:preview.length,validCount:preview.filter(p=>p.status==='valid').length,warningCount:preview.filter(p=>p.status==='warning').length,duplicateCount:preview.filter(p=>p.status==='duplicate').length,errorCount:preview.filter(p=>p.status==='error').length};
  if(id==='import-preview')return json({ok:true,summary,preview},200,headers);
  const selected=preview.filter(p=>p.normalized&&(p.status==='valid'||(p.status==='warning'&&body.includeWarnings===true))).map(p=>normalizeQuestion(p.normalized as unknown as Row));
  if(!selected.length)return fail('No valid new questions to import. Review the preview.');
  const result=await write('import',null,selected);if(!result.ok)return fail(String(result.error||'Import failed.'),409);
  return json({...result,forcedStatus:targetStatus,skippedDuplicates:summary.duplicateCount+Number(result.skippedDuplicates||0),skippedErrors:summary.errorCount+preview.filter(p=>p.status==='warning'&&body.includeWarnings!==true).length},200,headers);
 }
 if(slug[1]==='action'&&method==='POST'){const action=String(body.action||'');if(!['delete','restore','submit-review'].includes(action))return fail('Unknown question action.');const r=await write(action,id,[]);return r.ok?json(r,200,headers):fail(String(r.error||'Action failed.'),409);}
 if((!id&&method==='POST')||(id&&method==='PUT'&&!slug[1])){let q:Row;try{q=normalizeQuestion(body);}catch(e){return fail(e instanceof Error?e.message:'Invalid question.');}const r=await write(id?'edit':'create',id,[q]);return r.ok?json(r,id?200:201,headers):fail(String(r.error||'Save failed.'),409);}
 return fail('Method not allowed.',405);
}

async function verifyLiveMockTest(request:Request,env:Env,id:string,json:Json,actor:Actor):Promise<Response>{
  const headers={'Cache-Control':'no-store'};
  const fail=(error:string,status=400)=>json({ok:false,error},status,headers);
  if(!safeId(id))return fail('Invalid mock test ID.');
  const body=await request.json().catch(()=>null) as {action?:unknown;notes?:unknown}|null;
  if(!body||typeof body.action!=='string')return fail('A mock test action is required.');
  if(body.action==='unpublish'){const r=await supabaseRpc(env,'netoday_question_manage_v1',{p_action:'unpublish-test',p_id:id,p_rows:[],p_actor_email:actor.email,p_actor_role:actor.role});if(!r.ok)return fail('Could not unpublish the test.',502);const data=examOne(r.data);return data.ok?json(data,200,headers):fail(String(data.error||'Could not unpublish.'),409);}
  if(body.action==='publish'){
    const r=await supabaseRpc(env,'netoday_cbt_v1',{p_action:'publish',p_user_id:'admin:'+actor.id,p_email:actor.email,p_display_name:'Super Admin',p_target:id,p_payload:{}});
    if(!r.ok)return fail('Could not publish the mock test.',502);
    const data=examOne(r.data);if(!data.ok)return fail(String(data.error||'Publication failed.'),409);
    await log(env,actor,'MOCK_TEST_PUBLISH',id,'Published free server-scored mock examination with '+data.questionCount+' linked questions.');
    return json({ok:true,questionCount:data.questionCount},200,headers);
  }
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


// Live, free, server-scored CBT. No customer-supplied identity or answer key is trusted.
async function liveCbt(request:Request,env:Env,url:URL,json:Json):Promise<Response>{
 const headers:Record<string,string>={'Cache-Control':'no-store'};
 const out=(v:unknown,status=200)=>json(v,status,headers);
 const fail=(error:string,status=400)=>out({ok:false,error},status);
 const path=url.pathname,method=request.method.toUpperCase();
 const read=async(q:string):Promise<Row[]>=>{const r=await supabaseRest<Row[]>(env,q);if(!r.ok||!r.data)throw Error('Exam database read failed');return r.data;};
 const preview=url.searchParams.get('preview')==='1'||request.headers.get('X-Exam-Preview')==='1';
 const where='deleted_at=is.null&is_free=eq.true&result_release_mode=eq.instant&randomize_questions=eq.false&randomize_options=eq.false';
 const selection='&select=*,exam_categories(name,is_active,verification_status,deleted_at),mock_test_questions(id),mock_test_sections(id,name,duration_minutes,display_order)';
 const meta=(t:Row)=>({id:t.id,slug:t.slug,title:t.title,examCategoryId:t.exam_category_id,examCategoryName:examOne(t.exam_categories).name||t.exam_category,testSeriesId:t.test_series_id,testType:t.test_type,description:t.description,syllabusSummary:t.syllabus_summary,instructions:t.instructions,durationMinutes:t.duration_minutes,marksPerQuestion:t.marks_per_question,negativeMarks:t.negative_marks,qualifyingMarks:t.qualifying_marks,difficulty:t.difficulty,language:t.language,isFree:t.is_free,pricePaise:t.price_paise,questionCount:examRows(t.mock_test_questions).length,maxAttempts:t.max_attempts,resultReleaseMode:t.result_release_mode,allowBackNavigation:true,sectionTimingEnabled:false,sections:examRows(t.mock_test_sections).map(examCamel),unlocked:true});
 const available=(t:Row,pr=false)=>{const c=examOne(t.exam_categories);return c.is_active===true&&!c.deleted_at&&(pr||c.verification_status==='published')&&(pr||!t.scheduled_publish_at||Date.parse(String(t.scheduled_publish_at))<=Date.now());};
 const catalog=async()=>{const rows=await read('mock_tests?'+where+'&workflow_status=eq.published'+selection+'&order=published_at.desc&limit=100');return rows.filter(t=>available(t)&&examRows(t.mock_test_questions).length>0).map(meta);};
 if(method==='GET'&&path==='/api/exams/catalog'){const tests=await catalog();return out({ok:true,tests,categories:[...new Map(tests.map(t=>[t.examCategoryId,{id:t.examCategoryId,name:t.examCategoryName}])).values()],series:[]});}
 if(method==='GET'&&path==='/api/exams/leaderboard'){
  const tests=await catalog();const filter=url.searchParams.get('mockTestId');const ids=tests.filter(t=>!filter||t.id===filter).map(t=>String(t.id)).filter(safeId);if(!ids.length)return out({ok:true,leaderboard:[],totalEligibleAttempts:0,tieBreakingRules:[]});
  const days=Math.min(365,Math.max(0,Number(url.searchParams.get('days'))||0));const date=days?'&computed_at=gte.'+encodeURIComponent(new Date(Date.now()-days*86400000).toISOString()):'';
  const rows=await read('exam_results?mock_test_id=in.('+ids.join(',')+')&user_id=not.like.qa%3A*'+date+'&select=id,mock_test_id,total_marks,obtained_marks,accuracy_percent,completion_time_seconds,computed_at&order=obtained_marks.desc,accuracy_percent.desc,completion_time_seconds.asc,computed_at.asc&limit=1000');
  const leaderboard=rows.slice(0,50).map((r,i)=>({...examCamel(r),rank:i+1,anonymizedId:String(r.id).slice(-8),displayName:'Aspirant '+String(r.id).slice(-6).toUpperCase(),mockTestTitle:tests.find(t=>t.id===r.mock_test_id)?.title||'Mock test',submittedAt:r.computed_at,percentile:Math.round(10000*(rows.length-i)/rows.length)/100}));return out({ok:true,leaderboard,totalEligibleAttempts:rows.length,tieBreakingRules:['Score','Accuracy','Completion time']});
 }
 if(method!=='GET'&&request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return fail('Invalid request origin.',403);
 let userId='',email='',displayName='Aspirant';
 if(preview){const actor=await actorFor(request,env);if(actor?.role!=='super_admin')return fail('Super Admin preview access required.',403);userId='qa:'+actor.id;email=actor.email;displayName='Private QA';}
 else if(request.headers.get('Authorization')){const user=await firebaseIdentity(request)||await verifySupabaseUser(request,env).catch(()=>null);if(!user?.emailConfirmed)return fail('Please sign in again.',401);userId=user.id;email=user.email;}
 else {let token=request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-netoday-cbt=([a-f0-9]{64})(?:;|$)/)?.[1];if(!token&&method==='POST'&&path==='/api/exams/attempts/start'){token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');headers['Set-Cookie']='__Host-netoday-cbt='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000';}if(token){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));userId='guest:'+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');}}
 const getTest=async(filter:string)=>{const rows=await read('mock_tests?'+where+'&'+filter+'&workflow_status='+ (preview?'in.(verified,published)':'eq.published')+selection+'&limit=1');return rows.find(t=>available(t,preview));};
 const detail=path.match(/^\/api\/exams\/tests\/([a-zA-Z0-9_-]{1,80})$/);
 if(method==='GET'&&detail){const t=await getTest('slug=eq.'+encodeURIComponent(detail[1]));return t?out({ok:true,test:meta(t)}):fail('Examination not found.',404);}
 const emptyDash={ok:true,activeAttempts:[],completedResults:[],subjectAnalysis:[],recommendedTopics:[],incorrectRevision:[],savedQuestions:[],availableTests:path==='/api/exams/student/dashboard'?await catalog():[],entitlements:[],upcomingSchedules:[]};
 if(!userId){if(method==='GET'&&path==='/api/exams/student/dashboard')return out(emptyDash);return fail('Start an examination or sign in first.',401);}
 const rpc=async(action:string,target:string,payload:Row={})=>{const r=await supabaseRpc(env,'netoday_cbt_v1',{p_action:action,p_user_id:userId,p_email:email,p_display_name:displayName,p_target:target,p_payload:{...payload,preview}});if(!r.ok)throw Error('Exam action failed');return examOne(r.data);};
 const attemptById=async(id:string)=> (await read('exam_attempts?id=eq.'+encodeURIComponent(id)+'&user_id=eq.'+encodeURIComponent(userId)+'&limit=1'))[0];
 const responsesFor=async(id:string)=>Object.fromEntries((await read('exam_responses?attempt_id=eq.'+encodeURIComponent(id)+'&limit=500')).map(r=>[String(r.question_id),{questionId:r.question_id,selectedOptionIndices:r.selected_option_indices,numericalResponse:r.numerical_response,status:r.question_status,timeSpentSeconds:r.time_spent_seconds,updatedAt:r.updated_at}]));
 const remaining=(a:Row)=>Math.max(0,Math.ceil((Date.parse(String(a.expires_at))-Date.now())/1000));
 const state=async(a:Row)=>({id:a.id,mockTestId:a.mock_test_id,status:a.status,mode:a.mode,startedAt:a.started_at,expiresAt:a.expires_at,remainingSeconds:remaining(a),markingSnapshot:a.marking_snapshot,questions:examRows(a.question_snapshot).map(q=>({questionId:q.questionId,questionCode:q.questionCode,sectionId:q.sectionId,sectionName:q.sectionName,subjectName:q.subjectName,topicName:q.topicName,questionType:q.questionType,passageText:q.passageText,questionText:q.questionText,questionImageUrl:q.questionImageUrl,options:q.options,positiveMarks:q.positiveMarks,negativeMarks:q.negativeMarks,difficulty:q.difficulty,language:q.language})),responses:await responsesFor(String(a.id)),resultAvailable:['submitted','auto_submitted'].includes(String(a.status))});
 const resultFor=async(a:Row)=>{if(!['submitted','auto_submitted'].includes(String(a.status)))return fail('Submit the examination first.',409);const r=(await read('exam_results?attempt_id=eq.'+encodeURIComponent(String(a.id))+'&user_id=eq.'+encodeURIComponent(userId)+'&limit=1'))[0];if(!r)return fail('Result not available.',404);const responses=await responsesFor(String(a.id));const {userId:privateId,...result}=examCamel(r);return out({ok:true,result:{...result,userId:'',mockTestTitle:examOne(a.marking_snapshot).title,displayName},review:examRows(a.question_snapshot).map(q=>({...q,response:responses[String(q.questionId)]||null})),releaseAllowed:true,rankInfo:null,autoSubmitted:a.status==='auto_submitted'});};
 if(method==='POST'&&path==='/api/exams/attempts/start'){const b=await request.json() as Row;const id=String(b.mockTestId||'');if(!safeId(id))return fail('Invalid test.');const t=await getTest('id=eq.'+encodeURIComponent(id));if(!t)return fail('Exam not available.',404);const r=await rpc('start',id);if(!r.ok)return out(r,409);const a=await attemptById(String(r.attemptId));if(!a)return fail('Could not recover attempt.',502);return out({ok:true,resumed:r.resumed,attempt:await state(a),testMeta:meta(t)});}
 const at=path.match(/^\/api\/exams\/attempts\/([a-zA-Z0-9_-]{1,80})(?:\/(response|submit|result))?$/);
 if(at){const a=await attemptById(at[1]);if(!a)return fail('Examination attempt not found.',404);if(method==='GET'&&!at[2])return out({ok:true,attempt:await state(a)});if(method==='PUT'&&at[2]==='response'){const b=await request.json() as Row;const r=await rpc('response',at[1],b);return out(r,r.ok?200:409);}if(method==='POST'&&at[2]==='submit'){const r=await rpc('submit',at[1]);if(!r.ok)return out(r,409);const latest=await attemptById(at[1]);if(!latest)return fail('Result unavailable.',502);return resultFor(latest);}if(method==='GET'&&at[2]==='result')return resultFor(a);return fail('Method not allowed.',405);}
 if(method==='GET'&&path==='/api/exams/student/dashboard'){
 const attempts=await read('exam_attempts?user_id=eq.'+encodeURIComponent(userId)+'&order=started_at.desc&limit=100');const activeAttempts=await Promise.all(attempts.filter(a=>a.status==='active').map(async a=>({attemptId:a.id,mockTestId:a.mock_test_id,title:examOne(a.marking_snapshot).title,slug:emptyDash.availableTests.find(t=>t.id===a.mock_test_id)?.slug||'',startedAt:a.started_at,expiresAt:a.expires_at,remainingSeconds:remaining(a),answeredCount:Object.values(await responsesFor(String(a.id))).filter(r=>Array.isArray(r.selectedOptionIndices)&&r.selectedOptionIndices.length).length,totalQuestions:examRows(a.question_snapshot).length})));const results=await read('exam_results?user_id=eq.'+encodeURIComponent(userId)+'&order=computed_at.desc&limit=100');const completedResults=results.map(r=>({...examCamel(r),userId:'',mockTestTitle:examOne(attempts.find(a=>a.id===r.attempt_id)?.marking_snapshot).title||'Mock test',displayName}));return out({...emptyDash,activeAttempts,completedResults});}
 return fail('This examination feature is not available yet.',404);
}


// Question review is a transactional, Super Admin-only operation in production.
async function reviewLiveQuestions(request:Request,env:Env,url:URL,json:Json,actor:Actor,id:string|null):Promise<Response>{
  const headers={'Cache-Control':'no-store'};
  const fail=(error:string,status=400)=>json({ok:false,error},status,headers);
  if(request.method.toUpperCase()!=='POST')return fail('Method not allowed.',405);
  if(request.headers.get('Origin')&&request.headers.get('Origin')!==url.origin)return fail('Invalid request origin.',403);
  const body=await request.json().catch(()=>null) as Row|null;
  if(!body||typeof body!=='object'||Array.isArray(body))return fail('Question review payload required.');
  const batch=id===null;
  const ids=batch?body.ids:[id];
  if(!Array.isArray(ids)||ids.length<1||ids.length>100||ids.some(x=>typeof x!=='string'||!safeId(x))||new Set(ids).size!==ids.length)return fail('Select 1 to 100 valid, unique questions.');
  const status=body.status;
  if(typeof status!=='string'||!['verified','published','rejected','draft','pending_review'].includes(status)||(batch&&!['verified','published'].includes(status)))return fail('Invalid verification status.');
  const human=body.factualReviewByHuman===true;
  // The batch checkbox explicitly attests factual review AND answer keys; older clients only send one flag.
  const flags={factualReviewByHuman:human,answerVerified:batch?human:body.answerVerified===true,explanationVerified:body.explanationVerified===true,sourceVerified:body.sourceVerified===true};
  if(['verified','published'].includes(status)&&(!human||!flags.answerVerified))return fail('Confirm human factual review and answer key checks before verifying or publishing.');
  const notes=typeof body.reviewerNotes==='string'?body.reviewerNotes.trim():'';
  if(notes.length>3000)return fail('Reviewer notes must be 3,000 characters or fewer.');
  const r=await supabaseRpc<Row>(env,'netoday_question_review_v1',{p_ids:ids,p_status:status,p_batch:batch,p_flags:flags,p_notes:notes,p_actor_email:actor.email,p_actor_role:actor.role});
  if(!r.ok)return fail('Unable to save question review. Please retry.',502);
  const data=examOne(r.data);
  if(data.ok!==true)return fail(String(data.error||'Question review could not be saved.'),409);
  return json({ok:true,updated:data.updated,status:data.status},200,headers);
}

export async function handleStoreAdmin(request:Request,env:Env,url:URL,json:Json):Promise<Response|null> {
  const path=url.pathname, method=request.method.toUpperCase();
  if((env.STORE_MODE||'demo').toLowerCase()==='live'&&path.startsWith('/api/exams/')){if(!isSupabaseConfigured(env))return json({ok:false,error:'Database connection unavailable.'},503);try{return await liveCbt(request,env,url,json);}catch{return json({ok:false,error:'Could not complete examination request. Please retry.'},502,{'Cache-Control':'no-store'});}}
  const categoryRoute=path==='/api/admin/categories'||path.startsWith('/api/admin/categories/');
  const staffRoute=path==='/api/admin/staff'||path==='/api/admin/rbac/matrix'||path==='/api/admin/security/logs';
  const me=path==='/api/auth/me'&&method==='GET';
  const gatewayRoute=(env.STORE_MODE||'demo').toLowerCase()==='live'&&(path==='/api/admin/payments/settings'||path==='/api/admin/payments/test-connection');
  const orderRoute=(env.STORE_MODE||'demo').toLowerCase()==='live'&&(path==='/api/admin/orders'||path==='/api/admin/orders/export'||/^\/api\/admin\/orders\/ORD-[a-f0-9]{32}\/invoice$/.test(path));
  const examRoute=method==='GET'&&(env.STORE_MODE||'demo').toLowerCase()==='live'&&path.startsWith('/api/admin/exams/')&&examReadPaths.has(path.split('/').pop()||'');
  const mockTestAction=(env.STORE_MODE||'demo').toLowerCase()==='live'?path.match(/^\/api\/admin\/exams\/tests\/([a-zA-Z0-9_-]{1,80})\/action$/):null;
  const qbMatch=path.match(/^\/api\/admin\/exams\/questions\/([a-zA-Z0-9_-]{1,80})(?:\/(action|rescore))?$/);
  const questionManage=(env.STORE_MODE||'demo').toLowerCase()==='live'&&((path==='/api/admin/exams/questions'&&method==='POST')||!!(qbMatch&&((method==='PUT'&&!qbMatch[2])||(method==='POST'&&(['import-preview','import-commit'].includes(qbMatch[1])||qbMatch[2])))));
  const questionReview=(env.STORE_MODE||'demo').toLowerCase()==='live'?(path==='/api/admin/exams/questions/batch-verify'?{id:null}:path.match(/^\/api\/admin\/exams\/questions\/([a-zA-Z0-9_-]{1,80})\/verify$/)?{id:path.split('/')[5]}:null):null;
  const productRoute=productAdminRoute(path);
  const mediaRoute=mediaAdminRoute(path);
  const cmsRoute=cmsAdminRoute(path);
  if (!categoryRoute&&!staffRoute&&!me&&!productRoute&&!mediaRoute&&!cmsRoute&&!gatewayRoute&&!orderRoute&&!examRoute&&!mockTestAction&&!questionReview&&!questionManage) return null;
  if (!isSupabaseConfigured(env)) return json({ok:false,error:'Database connection unavailable.'},503);
  const actor=await actorFor(request,env);
  if (!actor) return json({ok:false,error:'Sign in with your verified account.'},401);
  if(questionReview){
    if(actor.role!=='super_admin')return json({ok:false,error:'Super Admin access required.'},403,{'Cache-Control':'no-store'});
    try{return await reviewLiveQuestions(request,env,url,json,actor,questionReview.id);}catch{return json({ok:false,error:'Could not complete question verification. Please retry.'},502,{'Cache-Control':'no-store'});}
  }
  if(questionManage){if(actor.role!=='super_admin')return json({ok:false,error:'Super Admin access required.'},403,{'Cache-Control':'no-store'});try{return await manageLiveQuestions(request,env,url,json,actor);}catch{return json({ok:false,error:'Could not complete question management. Retry shortly.'},502,{'Cache-Control':'no-store'});}}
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
