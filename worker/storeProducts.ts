/** Durable product administration for the Cloudflare runtime. All writes and
 * private file operations are restricted to the verified store owner.
 */
import { PDFDocument, PDFName } from 'pdf-lib';
import { computeProductAnalytics, sanitizeSafeText, sanitizeProductSlug, validateProductPayload, type ExtendedProductRecord, type ProductVerificationChecklist, type VerificationWorkflowStatus, type DownloadAuditRecord } from '../src/shared/productCatalog.ts';
import { formatFileSize, maskExternalPdfUrl, sanitizePdfFileName, validateExternalPdfUrl, resolvePdfImportSource, isTrustedPdfImportTarget, readVerifiedPdfBytes, PdfImportError } from '../src/shared/pdfSource.ts';
import { createSignedDownloadUrl, isSupabaseConfigured, supabaseRest, supabaseRpc } from './supabase.ts';
import type { Env, AuthenticatedUser } from './types.ts';

type Row = Record<string, any>;
type Json = (data:unknown, status?:number, headers?:Record<string,string>)=>Response;
const ROOT='/api/admin/products';
const TOKEN=/^[a-zA-Z0-9_-]{1,80}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const emptyChecks=():ProductVerificationChecklist=>({descriptionReviewed:false,pricingVerified:false,fileIntegrityVerified:false,contentFactChecked:false,sampleChecked:false});
const workflowStatuses=['draft','pending_review','verified','published','rejected','correction_required','archived','unpublished'];
const pathId=(id:string)=>encodeURIComponent(id);
const error=(json:Json,message:string,status=400)=>json({ok:false,error:message},status);
const now=()=>new Date().toISOString();
function checks(value:unknown):ProductVerificationChecklist {
  const o=value&&typeof value==='object'?value as Row:{};
  return Object.fromEntries(Object.keys(emptyChecks()).map(k=>[k,o[k]===true])) as unknown as ProductVerificationChecklist;
}
export function productAdminRoute(path:string) {
  return path===ROOT||path.startsWith(ROOT+'/')||path==='/api/admin/product-verifications'||path==='/api/admin/downloads/logs';
}
export function asProduct(r:Row,files:Row[]=[],versions:Row[]=[]):ExtendedProductRecord {
  const main=files.find(f=>f.product_id===r.id&&f.kind==='main_pdf'&&f.is_active);
  const sample=files.find(f=>f.product_id===r.id&&f.kind==='sample_pdf'&&f.is_active);
  return {
    id:String(r.id), title:String(r.title||''), slug:String(r.slug||''), categoryId:String(r.category_id||''), subcategory:r.subcategory||undefined,
    shortDescription:r.short_description||'', fullDescription:r.full_description||'', regularPricePaise:Number(r.regular_price_paise||0),
    discountedPricePaise:Number(r.discounted_price_paise||0), coverImage:r.cover_image||'', coverTheme:r.cover_theme||'navy',
    galleryImages:Array.isArray(r.gallery_images)?r.gallery_images:[], fileFormat:r.file_format||'PDF',fileSize:r.file_size||'Pending Upload',
    pages:Number(r.pages||0),questionCount:r.question_count==null?undefined:Number(r.question_count),examName:r.exam_name||undefined,examYear:r.exam_year||undefined,
    subject:r.subject||undefined,language:r.language||'English',author:r.author||'NEToday Editorial Team',version:r.version||'1.0',
    lastUpdated:String(r.updated_at||r.created_at||'').slice(0,10),tags:Array.isArray(r.tags)?r.tags:[],seoTitle:r.seo_title||r.title,
    metaDescription:r.meta_description||'',seoImage:r.seo_image||undefined,downloadLimit:Number(r.download_limit||5),accessDurationDays:Number(r.access_duration_days||365),
    featured:Boolean(r.featured),bestseller:Boolean(r.bestseller),isBundle:Boolean(r.is_bundle),isFree:Boolean(r.is_free),status:r.status||'draft',
    tableOfContents:Array.isArray(r.table_of_contents)?r.table_of_contents:[],samplePreviewNote:r.sample_preview_note||'',
    saleStartAt:r.sale_start_at||undefined,saleEndAt:r.sale_end_at||undefined,scheduledPublishAt:r.scheduled_publish_at||undefined,
    verificationStatus:r.verification_status||'draft',visibility:r.visibility||'public',releaseNotes:r.release_notes||undefined,viewsCount:Number(r.views_count||0),
    deletedAt:r.deleted_at||null,createdAt:r.created_at,updatedAt:r.updated_at,hasPdfAttached:Boolean(main),
    pdfFileName:main?.file_name,pdfSourceType:main?.source_type,hasSampleAttached:Boolean(sample),sampleFileName:sample?.file_name,
    sampleSizeLabel:sample?formatFileSize(Number(sample.size_bytes)):undefined,versionHistoryCount:versions.filter(v=>v.product_id===r.id).length
  };
}
function productWrite(d:Partial<ExtendedProductRecord>) {
  return { title:d.title,slug:d.slug,category_id:d.categoryId,subcategory:d.subcategory||null,short_description:d.shortDescription||'',full_description:d.fullDescription||'',
    regular_price_paise:d.isFree?0:d.regularPricePaise,discounted_price_paise:d.discountedPricePaise,cover_image:d.coverImage||null,cover_theme:d.coverTheme||'navy',
    gallery_images:d.galleryImages||[],file_format:d.fileFormat||'PDF',pages:d.pages||0,question_count:d.questionCount??null,exam_name:d.examName||null,exam_year:d.examYear||null,
    subject:d.subject||null,language:d.language||'English',author:d.author||'NEToday Editorial Team',tags:d.tags||[],seo_title:d.seoTitle||d.title,meta_description:d.metaDescription||'',
    seo_image:d.seoImage||null,download_limit:d.downloadLimit,access_duration_days:d.accessDurationDays,featured:Boolean(d.featured),bestseller:Boolean(d.bestseller),
    is_bundle:Boolean(d.isBundle),is_free:Boolean(d.isFree),table_of_contents:d.tableOfContents||[],sample_preview_note:d.samplePreviewNote||'',
    sale_start_at:d.saleStartAt||null,sale_end_at:d.saleEndAt||null,visibility:d.visibility||'public',release_notes:d.releaseNotes||null,
    verification_status:'draft',status:'draft',scheduled_publish_at:d.scheduledPublishAt||null,updated_at:now() };
}
function asVerification(p:Row,v?:Row) {
  const current=v?.status===p.verification_status&&p.verification_status!=='draft';
  return {id:v?.id||'ver-'+p.id,productId:p.id,productTitle:p.title,status:p.verification_status||'draft',
    checklist:current?checks(v?.checklist):emptyChecks(),reviewerNotes:current?v?.reviewer_notes||'':'',
    reviewerEmail:current?v?.reviewer_email||undefined:undefined,verifiedAt:current?v?.verified_at||undefined:undefined,
    updatedAt:p.updated_at,history:Array.isArray(v?.history)?v!.history:[]};
}
function asFile(f:Row) {
  return {id:f.id,productId:f.product_id,kind:f.kind,sourceType:f.source_type,fileName:f.file_name,
    displayLabel:f.source_type==='url'?maskExternalPdfUrl(f.external_url||''):f.file_name,mimeType:f.mime_type,sizeBytes:Number(f.size_bytes||0),
    sizeLabel:formatFileSize(Number(f.size_bytes||0)),sha256:f.sha256||undefined,version:f.version,uploadedBy:f.uploaded_by,uploadedAt:f.uploaded_at,isActive:Boolean(f.is_active)};
}
function asVersion(v:Row) {
  return {id:v.id,productId:v.product_id,version:v.version,releaseDate:v.release_date||v.published_at,changeNotes:v.change_notes||v.changelog||'',
    fileId:v.file_id,fileName:v.file_name||'',sizeLabel:v.size_label||v.file_size||'',sha256:v.sha256||undefined,uploadedBy:v.uploaded_by||'',isCurrent:Boolean(v.is_current),updateEligible:Boolean(v.update_eligible)};
}
function summary(f:Row) {
  const a=asFile(f);
  return {productId:a.productId,sourceType:a.sourceType,fileName:a.fileName,sizeBytes:a.sizeBytes,sizeLabel:a.sizeLabel,displayLabel:a.displayLabel,
    externalUrl:f.source_type==='url'?f.external_url:undefined,uploadedAt:a.uploadedAt,sha256:a.sha256};
}
async function getRows(env:Env,table:string,filter=''):Promise<Row[]> {
  const r=await supabaseRest<Row[]>(env,table+'?'+filter);
  if(!r.ok||!r.data)throw new Error('Database read failed: '+table);
  return r.data;
}
async function one(env:Env,id:string):Promise<Row|undefined> {return (await getRows(env,'products','id=eq.'+pathId(id)+'&limit=1'))[0];}
async function fileRows(env:Env,id:string):Promise<Row[]> {return getRows(env,'product_files','product_id=eq.'+pathId(id)+'&order=uploaded_at.desc');}
async function versionsRows(env:Env,id:string):Promise<Row[]> {return getRows(env,'product_versions','product_id=eq.'+pathId(id)+'&order=release_date.desc');}
async function decorated(env:Env,p:Row) {const [f,v]=await Promise.all([fileRows(env,p.id),versionsRows(env,p.id)]);return asProduct(p,f,v);}
async function audit(env:Env,actor:AuthenticatedUser,action:string,id:string,details:string) {
  await supabaseRest(env,'audit_logs',{method:'POST',body:JSON.stringify({actor_email:actor.email,actor_role:actor.role,action,target:id,details})}).catch(()=>null);
}
async function bodyOf(req:Request):Promise<Row|null> {const b=await req.json().catch(()=>null);return b&&typeof b==='object'&&!Array.isArray(b)?b as Row:null;}
function dbError(json:Json, r:{status:number;error?:string},fallback:string) {
  let code='';try {code=JSON.parse(r.error||'{}').code||'';}catch{}
  if(code==='23505'||r.status===409)return error(json,'A product slug or version already exists. Use a unique value.',409);
  if(code==='40001')return error(json,'Product changed since it was loaded. Refresh and retry.',409);
  if(code==='22023')return error(json,'Complete the required verification, active category and PDF checks first.',400);
  if(code==='P0002')return error(json,'Product or version not found.',404);
  return error(json,fallback,502);
}
async function writeProduct(env:Env,p:Row|undefined,body:Row,json:Json,actor:AuthenticatedUser,duplicate=false) {
  const valid=validateProductPayload(body,p?.id);
  if(!valid.ok)return error(json,valid.error);
  const d=valid.data;
  const numerics=[d.regularPricePaise,d.discountedPricePaise,d.pages,d.downloadLimit,d.accessDurationDays,d.questionCount??0];
  if(numerics.some(n=>!Number.isSafeInteger(n)||Number(n)<0||Number(n)>2_000_000_000))return error(json,'Enter valid numerical values.');
  if(!d.isFree&&Number(d.discountedPricePaise)<=0)return error(json,'Paid products must have a sale price greater than ₹0.');
  if(d.saleStartAt&&!Number.isFinite(Date.parse(d.saleStartAt))||d.saleEndAt&&!Number.isFinite(Date.parse(d.saleEndAt)))return error(json,'Invalid sale date.');
  if(d.saleStartAt&&d.saleEndAt&&Date.parse(d.saleStartAt)>Date.parse(d.saleEndAt))return error(json,'Sale end must be after its start.');
  if(d.scheduledPublishAt&&!Number.isFinite(Date.parse(d.scheduledPublishAt)))return error(json,'Invalid scheduled publication date.');
  if(!d.categoryId||!TOKEN.test(d.categoryId))return error(json,'Select an active category.');
  const cats=await getRows(env,'categories','id=eq.'+pathId(d.categoryId)+'&deleted_at=is.null&status=eq.active&select=id&limit=1');
  if(!cats.length)return error(json,'Create or select an active category before saving a product.');
  const id=p?.id||'prod-'+crypto.randomUUID();
  const data=productWrite(d);
  const result=await supabaseRest<Row[]>(env,p?'products?id=eq.'+pathId(id)+'&updated_at=eq.'+pathId(p.updated_at):'products',
    {method:p?'PATCH':'POST',body:JSON.stringify(p?data:{...data,id,version:d.version||'1.0',file_size:'Pending Upload'})});
  if(!result.ok)return dbError(json,result,'Could not save product in the database.');
  if(!result.data?.[0])return error(json,'Product changed; refresh and retry.',409);
  await audit(env,actor,duplicate?'PRODUCT_DUPLICATED':p?'PRODUCT_UPDATED':'PRODUCT_CREATED',id,String(d.title));
  return json({ok:true,product:await decorated(env,result.data[0])},p?200:201);
}
async function workflow(env:Env,p:Row,actor:AuthenticatedUser,status:string,checklist:ProductVerificationChecklist,notes:string,schedule?:string) {
  return supabaseRpc<{product:Row;verification:Row}>(env,'store_product_workflow',{
    p_id:p.id,p_expected:p.updated_at,p_status:status,p_checklist:checklist,p_notes:notes,p_actor:actor.email,p_scheduled:schedule||null});
}
async function transition(env:Env,p:Row,action:string,body:Row,actor:AuthenticatedUser,json:Json):Promise<Response> {
  if(p.deleted_at&&action!=='restore')return error(json,'Restore this product first.',409);
  let patch:Row|undefined; let status:string|undefined;
  if(action==='delete')patch={deleted_at:now(),status:'archived',verification_status:'archived',scheduled_publish_at:null};
  else if(action==='restore')patch={deleted_at:null,status:'draft',verification_status:'draft',scheduled_publish_at:null};
  else if(action==='archive')status='archived';
  else if(action==='unpublish')status='unpublished';
  else if(action==='submit-review')status='pending_review';
  else if(action==='publish')status='published';
  else if(action==='schedule')status='verified';
  else if(['toggle-featured','feature','unfeature'].includes(action))patch={featured:action==='feature'||(action==='toggle-featured'&&!p.featured)};
  else return error(json,'Unknown product action.');
  let saved:Row|undefined;
  if(patch){
    const r=await supabaseRest<Row[]>(env,'products?id=eq.'+pathId(p.id)+'&updated_at=eq.'+pathId(p.updated_at),{method:'PATCH',body:JSON.stringify({...patch,updated_at:now()})});
    if(!r.ok)return dbError(json,r,'Could not update product.');
    saved=r.data?.[0];
  }else if(action==='publish'){
    const r=await supabaseRpc<{product:Row;verification:Row}>(env,'store_direct_publish_product',{
      p_id:p.id,p_expected:p.updated_at,p_actor:actor.email
    });
    if(!r.ok||!r.data){
      let code='';try{code=JSON.parse(r.error||'{}').code||'';}catch{}
      if(code==='22023')return error(json,'Attach a main PDF, select an active category and complete the product details before publishing.',400);
      return dbError(json,r,'Could not publish product.');
    }
    saved=r.data.product;
  }else{
    const v=(await getRows(env,'product_verifications','product_id=eq.'+pathId(p.id)+'&limit=1'))[0];
    if(action==='schedule'&&(!['verified','published'].includes(p.verification_status)||v?.status!==p.verification_status))return error(json,'Approve the product in the Product Verification Centre before publishing.',409);
    const when=action==='schedule'&&typeof body.scheduledPublishAt==='string'?body.scheduledPublishAt:undefined;
    if(action==='schedule'&&(!when||!Number.isFinite(Date.parse(when))||Date.parse(when)<=Date.now()))return error(json,'Choose a future publication date.');
    const c=action==='submit-review'?emptyChecks():checks(v?.checklist);
    const r=await workflow(env,p,actor,status!,c,action==='submit-review'?'Submitted for review':v?.reviewer_notes||'',when||(action==='submit-review'?p.scheduled_publish_at:undefined));
    if(!r.ok||!r.data)return dbError(json,r,'Could not update product workflow.');
    saved=r.data.product;
  }
  if(!saved)return error(json,'Product changed; refresh and retry.',409);
  await audit(env,actor,'PRODUCT_'+action.toUpperCase().replace(/-/g,'_'),p.id,p.title);
  return json({ok:true,product:await decorated(env,saved)});
}
async function signedFile(env:Env,f:Row) {
  if(f.source_type==='url'){
    const result=validateExternalPdfUrl(f.external_url||'');
    return result.ok?result.normalizedUrl:undefined;
  }
  const url=await createSignedDownloadUrl(env,env.SUPABASE_PRIVATE_BUCKET||'paid-pdfs',f.storage_key,300);
  return url.ok?url.signedUrl:undefined;
}
async function upload(env:Env,request:Request,url:URL,p:Row,actor:AuthenticatedUser,json:Json,legacy=false,external=false) {
  if(p.deleted_at)return error(json,'Restore the product first.',409);
  const kind=legacy?'main_pdf':url.searchParams.get('kind');
  if(kind!=='main_pdf'&&kind!=='sample_pdf')return error(json,'Select main or sample PDF.');
  const body=external?await bodyOf(request):null;
  const source=external?resolvePdfImportSource(typeof body?.url==='string'?body.url:''):null;
  if(source&&!source.ok)return error(json,source.error);
  if(source?.ok&&!source.provider)return error(json,'This host must allow browser PDF import. Use the Product editor Paste PDF Link option or upload the downloaded file.');
  const rawName=external&&source?.ok?(typeof body?.fileName==='string'&&body.fileName.trim()?body.fileName:source.fileName):url.searchParams.get('fileName')||request.headers.get('X-File-Name')||'edition.pdf';
  const zip=!external && !legacy && kind==='main_pdf' && /\.zip$/i.test(rawName);
  const mime=zip?'application/zip':'application/pdf';
  const fileName=zip?sanitizePdfFileName(rawName.replace(/\.zip$/i,'')).replace(/\.pdf$/i,'.zip'):sanitizePdfFileName(rawName);
  const version=legacy ? (await versionsRows(env,p.id)).some(v=>v.version===p.version)?'v-'+Date.now():p.version : (url.searchParams.get('version')||p.version||'1.0').trim();
  if(!/^[a-zA-Z0-9._-]{1,30}$/.test(version))return error(json,'Enter a valid version (letters, digits, dots or hyphens).');
  if(kind==='main_pdf'&&(await versionsRows(env,p.id)).some(v=>v.version===version))return error(json,'This file version exists. Enter a new version.',409);
  const id='file-'+crypto.randomUUID(), bucket=env.SUPABASE_PRIVATE_BUCKET||'paid-pdfs';
  const key=kind+'/'+p.id+'/'+id+'/'+fileName;
  let bytes:Uint8Array<ArrayBuffer>;
  try {
    if(source?.ok&&source.provider){
      // Never forward auth headers, cookies or storage credentials to a source.
      // Recheck the same provider on every redirect to avoid arbitrary Worker fetches.
      const signal=AbortSignal.timeout(30000);
      let target=source.url;
      let fetched:Response|null=null;
      for(let hop=0;hop<=4;hop++){
        if(!isTrustedPdfImportTarget(target,source.provider))throw new PdfImportError('Source redirected to an unsupported host. Use a direct PDF link or upload the file.');
        const remote=await fetch(target,{method:'GET',redirect:'manual',credentials:'omit',headers:{Accept:'application/pdf, application/octet-stream'},signal});
        if([301,302,303,307,308].includes(remote.status)){
          const location=remote.headers.get('Location');
          await remote.body?.cancel().catch(()=>{});
          if(!location||hop===4)throw new PdfImportError('Too many source redirects. Use a direct PDF link.');
          target=new URL(location,target).toString();continue;
        }
        if(!remote.ok){await remote.body?.cancel().catch(()=>{});throw new PdfImportError('Could not download the PDF. Check that the file is publicly downloadable.',422);}
        fetched=remote;break;
      }
      if(!fetched)throw new PdfImportError('Could not download the PDF.');
      bytes=await readVerifiedPdfBytes(fetched);
    }else{
      if(request.headers.get('Content-Type')?.split(';')[0]!==mime)return error(json,'Select a valid PDF or ZIP file.',415);
      bytes=await readVerifiedPdfBytes(request,zip?'zip':'pdf');
    }
  }catch(e){
    if(e instanceof PdfImportError)return error(json,e.message,e.status);
    return error(json,external?'PDF link could not be downloaded. Check the file sharing permissions or upload the file.':'PDF transfer failed. Please retry.',422);
  }
  const size=bytes.byteLength;
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
  const sb=env.SUPABASE_URL!.replace(/\/$/,''),secret=env.SUPABASE_SERVICE_ROLE_KEY!;
  const response=await fetch(sb+'/storage/v1/object/'+pathId(bucket)+'/'+key.split('/').map(pathId).join('/'),{method:'POST',
    headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':mime,'x-upsert':'false'},body:bytes});
  if(!response.ok)return error(json,'Private file upload failed. Please try again.',502);
  // Register only the private copy; no source link is persisted or returned.
  const f={id,kind,source_type:'upload',file_name:fileName,storage_key:key,external_url:null,mime_type:mime,size_bytes:size,sha256,version,uploaded_by:actor.email,size_label:formatFileSize(size)};
  const registered=await supabaseRpc<{product:Row;file:Row}>(env,'store_attach_product_pdf',{
    p_id:p.id,p_file:f,p_notes:sanitizeSafeText(url.searchParams.get('changeNotes'),1000),p_update:url.searchParams.get('updateEligible')!=='false',p_bucket:bucket
  });
  if(!registered.ok||!registered.data){
    // A failed registration never reports success; leave the uniquely named private
    // object intact if the database outcome is uncertain to prevent deleting a committed file.
    return dbError(json,registered,'File registration failed. The product is unchanged; retry with a new version.');
  }
  await audit(env,actor,external?'PRODUCT_PDF_LINK_IMPORTED':'PRODUCT_PDF_ATTACHED',p.id,fileName);
  return json({ok:true,file:asFile(registered.data.file),pdf:summary(registered.data.file),product:await decorated(env,registered.data.product)});
}
export async function handleProductAdmin(request:Request,env:Env,url:URL,json:Json,actor:AuthenticatedUser):Promise<Response> {
  if(actor.role!=='super_admin')return error(json,'Super Admin access required for product management.',403);
  const path=url.pathname,method=request.method.toUpperCase();
  try {
    if(path===ROOT&&method==='POST'){
      const b=await bodyOf(request);if(!b)return error(json,'Invalid product request.');
      return await writeProduct(env,undefined,b,json,actor);
    }
    if((path===ROOT||path===ROOT+'/analytics'||path==='/api/admin/product-verifications'||path===ROOT+'/pdfs')&&method==='GET'){
      const [products,files,versions]=await Promise.all([
        getRows(env,'products','order=updated_at.desc&limit=1000'),getRows(env,'product_files','order=uploaded_at.desc&limit=1000'),getRows(env,'product_versions','order=release_date.desc&limit=1000')]);
      const decoratedProducts=products.map(p=>asProduct(p,files,versions));
      if(path===ROOT+'/pdfs')return json({ok:true,pdfs:Object.fromEntries(files.filter(f=>f.kind==='main_pdf'&&f.is_active).map(f=>[f.product_id,summary(f)]))});
      if(path==='/api/admin/product-verifications'){
        const verifications=await getRows(env,'product_verifications','limit=1000');
        const items=products.filter(p=>!p.deleted_at).map(p=>{
          const d=asProduct(p,files,versions);
          return {...asVerification(p,verifications.find(v=>v.product_id===p.id)),productSlug:p.slug,productPricePaise:d.discountedPricePaise,
            productRegularPricePaise:d.regularPricePaise,productIsFree:d.isFree,hasPdfAttached:d.hasPdfAttached,fileSize:d.fileSize,version:d.version};
        });return json({ok:true,items,requireVerificationBeforePublish:false});
      }
      if(path===ROOT+'/analytics'){
        const [orders,logs]=await Promise.all([getRows(env,'orders','select=payment_status,total_paise,order_items(product_id,price_paise,title,version,file_format)&order=created_at.desc&limit=1000'),getRows(env,'download_logs','order=downloaded_at.desc&limit=1000')]);
        const analytics=computeProductAnalytics({products:decoratedProducts,orders:orders.map(o=>({paymentStatus:o.payment_status,totalPaise:Number(o.total_paise),items:(o.order_items||[]).map((i:Row)=>({productId:i.product_id,pricePaise:Number(i.price_paise),title:i.title,version:i.version,fileFormat:i.file_format||'PDF'}))})),downloadLogs:logs.map(l=>({...l,productId:l.product_id,kind:l.kind||'main_pdf'})) as DownloadAuditRecord[],suspiciousAlerts:[]});
        return json({ok:true,analytics,alerts:[]});
      }
      const status=url.searchParams.get('status')||'all',search=(url.searchParams.get('search')||'').trim().toLowerCase();
      const includeDeleted=url.searchParams.get('includeDeleted')==='1';
      const list=decoratedProducts.filter(p=>(status==='trash'?Boolean(p.deletedAt):(includeDeleted||!p.deletedAt)&&(status==='all'||p.status===status||p.verificationStatus===status))&&(!search||[p.title,p.id,p.slug,p.examName||''].some(s=>s.toLowerCase().includes(search))));
      return json({ok:true,products:list,requireVerificationBeforePublish:false});
    }
    if(path==='/api/admin/downloads/logs'&&method==='GET'){
      const logs=await getRows(env,'download_logs','order=downloaded_at.desc&limit=200');
      return json({ok:true,logs:logs.map(l=>({id:l.id,tokenId:l.token_id||'',userId:l.user_id,userEmail:l.user_email||'',orderId:l.order_id,productId:l.product_id,
        productTitle:l.product_title||'',kind:l.kind||'main_pdf',watermarkRef:l.watermark_ref,ipSummary:l.ip_summary||'',userAgentSummary:l.user_agent_summary||'',downloadedAt:l.downloaded_at,status:l.status,suspiciousFlag:Boolean(l.suspicious_flag)})),alerts:[]});
    }
    if(path===ROOT+'/bulk'&&method==='POST'){
      const b=await bodyOf(request),ids=b?.ids;
      if(!b||!Array.isArray(ids)||!ids.length||ids.length>5||new Set(ids).size!==ids.length||!ids.every(i=>typeof i==='string'&&TOKEN.test(i)))return error(json,'Select 1–5 valid products per bulk action.');
      if(!['publish','unpublish','archive','delete','restore','feature','unfeature'].includes(b.action))return error(json,'Unknown bulk action.');
      let updatedCount=0;const failed:string[]=[];
      for(const id of ids){const p=await one(env,id);if(!p){failed.push(id);continue;}const r=await transition(env,p,b.action,b,actor,json);if(r.ok)updatedCount++;else failed.push(id);}
      return json({ok:true,updatedCount,failedCount:failed.length});
    }
    const match=path.match(/^\/api\/admin\/products\/([^/]+)(?:\/(.*))?$/);
    if(!match||!TOKEN.test(match[1]))return error(json,'Invalid product route.',404);
    const id=match[1],suffix=match[2]||'',p=await one(env,id);
    if(!p)return error(json,'Product not found.',404);
    if(!suffix&&method==='PUT'){
      if(p.deleted_at)return error(json,'Restore the product before editing.',409);
      const b=await bodyOf(request);if(!b)return error(json,'Invalid product request.');
      if(b.updatedAt&&b.updatedAt!==p.updated_at)return error(json,'Product changed; refresh and retry.',409);
      return await writeProduct(env,p,b,json,actor);
    }
    if(!suffix&&method==='GET')return json({ok:true,product:await decorated(env,p)});
    if(suffix==='duplicate'&&method==='POST'){
      const d=asProduct(p),copy=crypto.randomUUID().slice(0,8);
      return await writeProduct(env,undefined,{...d,title:d.title.slice(0,170)+' (Copy)',slug:sanitizeProductSlug(d.slug.slice(0,100)+'-copy-'+copy),featured:false,bestseller:false},json,actor,true);
    }
    if(suffix==='action'&&method==='POST'){
      const b=await bodyOf(request);if(!b)return error(json,'Invalid action.');
      return await transition(env,p,String(b.action||''),b,actor,json);
    }
    if(suffix==='versions'&&method==='GET'){
      const [v,f]=await Promise.all([versionsRows(env,id),fileRows(env,id)]);
      return json({ok:true,versions:v.map(asVersion),files:f.map(asFile)});
    }
    const rollback=suffix.match(/^versions\/([^/]+)\/rollback$/);
    if(rollback&&method==='POST'&&UUID.test(rollback[1])){
      const r=await supabaseRpc<Row>(env,'store_rollback_product_pdf',{p_id:id,p_version:rollback[1]});
      if(!r.ok||!r.data)return dbError(json,r,'Could not roll back PDF version.');
      await audit(env,actor,'PRODUCT_VERSION_ROLLBACK',id,r.data.version);
      return json({ok:true,product:await decorated(env,r.data)});
    }
    if(suffix==='files/upload'&&method==='POST')return await upload(env,request,url,p,actor,json);
    if(suffix==='files/import'&&method==='POST')return await upload(env,request,url,p,actor,json,false,true);
    if(suffix==='pdf-upload'&&method==='POST')return await upload(env,request,url,p,actor,json,true);
    if(suffix==='pdf-url'&&method==='POST')return await upload(env,request,url,p,actor,json,true,true);
    if(suffix==='pdf'&&method==='DELETE'){
      const r=await supabaseRpc<Row>(env,'store_detach_product_pdf',{p_id:id});
      if(!r.ok||!r.data)return dbError(json,r,'Could not detach PDF.');
      await audit(env,actor,'PRODUCT_PDF_DETACHED',id,'Kept PDF version records and customer delivery history.');
      return json({ok:true,productId:id});
    }
    if(suffix==='pdf/preview-token'&&method==='POST'){
      const f=(await fileRows(env,id)).find(f=>f.kind==='main_pdf'&&f.is_active);
      if(!f)return error(json,'No main PDF attached.',404);
      const downloadUrl=await signedFile(env,f);
      return downloadUrl?json({ok:true,downloadUrl,expiresAt:new Date(Date.now()+300000).toISOString()}):error(json,'Could not generate PDF preview.',502);
    }
    if(suffix==='verification'&&method==='POST'){
      if(p.deleted_at)return error(json,'Restore the product first.',409);
      const b=await bodyOf(request);if(!b)return error(json,'Invalid verification request.');
      const status=String(b.status||p.verification_status);
      if(!workflowStatuses.includes(status))return error(json,'Invalid verification status.');
      const v=(await getRows(env,'product_verifications','product_id=eq.'+pathId(id)+'&limit=1'))[0];
      const c=b.checklist?checks(b.checklist):checks(v?.status===p.verification_status?v.checklist:null);
      if(status==='verified'&&!['pending_review','verified'].includes(p.verification_status))return error(json,'Submit the draft for review first.',409);
      if(status==='published'&&!['verified','published'].includes(p.verification_status))return error(json,'Approve the product before publication.',409);
      const r=await workflow(env,p,actor,status,c,sanitizeSafeText(b.reviewerNotes,1000),['pending_review','verified'].includes(status)?p.scheduled_publish_at:undefined);
      if(!r.ok||!r.data)return dbError(json,r,'Could not update verification.');
      await audit(env,actor,'PRODUCT_VERIFICATION_UPDATED',id,status);
      return json({ok:true,verification:asVerification(r.data.product,r.data.verification),product:await decorated(env,r.data.product)});
    }
    return error(json,'Unsupported product action or method.',405);
  } catch(e) { console.error('Product admin operation failed',e instanceof Error?e.message:'Unknown error');return error(json,'Product service temporarily unavailable. Please retry.',503); }
}

/**
 * Build a new document from the first original page only. Keep the page geometry,
 * content and resources, but omit annotations, actions, attachment references,
 * article threads, page metadata and other unrelated page dictionary entries.
 * Never send the original on parsing/storage failure.
 */
export async function extractFirstPage(bytes:Uint8Array):Promise<Uint8Array<ArrayBuffer>> {
  const source=await PDFDocument.load(bytes,{ignoreEncryption:false,updateMetadata:false});
  if(source.getPageCount()<1)throw new Error('Empty PDF');
  const page=source.getPage(0);
  const keep=new Set(['Type','Parent','Resources','MediaBox','CropBox','BleedBox','TrimBox','ArtBox','Contents','Rotate','UserUnit','Group'].map(name=>PDFName.of(name).asString()));
  for(const key of page.node.keys())if(!keep.has(key.asString()))page.node.delete(key);
  const out=await PDFDocument.create();
  const [first]=await out.copyPages(source,[0]);
  out.addPage(first);
  if(out.getPageCount()!==1)throw new Error('Invalid sample page count');
  out.setTitle('NEToday Store — Original first page sample');
  return new Uint8Array(await out.save({useObjectStreams:true}));
}
function sampleResponse(bytes:Uint8Array<ArrayBuffer>) {
  return new Response(bytes,{headers:{'Content-Type':'application/pdf','Content-Disposition':'inline; filename="sample-page-1.pdf"','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
}
async function firstPageSample(env:Env,p:Row,f:Row,json:Json):Promise<Response>{
  if(typeof f.storage_key!=='string'||!f.storage_key.startsWith('main_pdf/'+p.id+'/')||f.storage_key.split('/').some((v:string)=>!v||v==='.'||v==='..'))return error(json,'Original PDF is not available.',404);
  const secret=env.SUPABASE_SERVICE_ROLE_KEY!;
  const base=env.SUPABASE_URL!.replace(/\/$/,'')+'/storage/v1/object/';
  const bucket=env.SUPABASE_PRIVATE_BUCKET||'paid-pdfs';
  const headers={apikey:secret,Authorization:'Bearer '+secret};
  const path=(key:string)=>pathId(bucket)+'/'+key.split('/').map(pathId).join('/');
  // Cache only server-generated first-page documents in private storage, keyed
  // by immutable main file identity, version and fingerprint. Replacements and
  // rollbacks automatically resolve their own page. No manually uploaded sample
  // or signed main-PDF link is ever returned to an anonymous visitor.
  const identity=JSON.stringify([p.id,f.id,f.version,f.sha256,f.storage_key]);
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity)))).map(b=>b.toString(16).padStart(2,'0')).join('');
  const cacheKey='first-page-v1/'+fingerprint+'.pdf';
  const get=(key:string)=>fetch(base+'authenticated/'+path(key),{method:'GET',headers,redirect:'manual',signal:AbortSignal.timeout(20000)});
  const cached=await get(cacheKey);
  if(cached.ok){
    const sample=await readVerifiedPdfBytes(cached);
    return sampleResponse(sample);
  }
  await cached.body?.cancel().catch(()=>{});
  const original=await get(f.storage_key);
  if(!original.ok){await original.body?.cancel().catch(()=>{});return error(json,'Original PDF is unavailable for preview.',503);}
  const source=await readVerifiedPdfBytes(original);
  const sample=await extractFirstPage(source);
  // Cache opportunistically; a failed cache write must not expose the original.
  const stored=await fetch(base+path(cacheKey),{method:'POST',headers:{...headers,'Content-Type':'application/pdf','x-upsert':'false'},body:sample,redirect:'manual',signal:AbortSignal.timeout(15000)}).catch(()=>null);
  await stored?.body?.cancel().catch(()=>{});
  return sampleResponse(sample);
}

/** Public product detail/sample: only a verified published product may reveal a sample.
 * Main PDF and all private storage keys are excluded.
 */
export async function handlePublicProduct(request:Request,env:Env,url:URL,json:Json):Promise<Response|null>{
  const m=url.pathname.match(/^\/api\/products\/([a-zA-Z0-9_-]{1,120})(\/sample)?$/);
  if(!m||request.method!=='GET')return null;
  if(!isSupabaseConfigured(env))return error(json,'Catalogue unavailable.',503);
  try {
    const filter=m[2]?'id':'slug';
    const p=(await getRows(env,'products',filter+'=eq.'+pathId(m[1])+'&status=eq.published&verification_status=eq.published&deleted_at=is.null&visibility=eq.public&limit=1'))[0];
    if(!p)return error(json,'Product not found.',404);
    if(!m[2])return json({ok:true,product:asProduct(p)},200,{'Cache-Control':'no-cache'});
    const f=(await fileRows(env,p.id)).find(f=>f.kind==='main_pdf'&&f.is_active&&f.source_type==='upload'&&f.version===p.version);
    if(!f||f.mime_type!=='application/pdf')return error(json,'PDF preview is not available for this product.',404);
    return await firstPageSample(env,p,f,json);
  }catch{return error(json,m[2]?'First-page sample temporarily unavailable.':'Catalogue temporarily unavailable.',503);}
}
