/** Owner-only CMS administration; public reads are restricted to published pages. */
import { INITIAL_SETTINGS, LEGAL_POLICIES } from '../src/data/catalog.ts';
import { createCmsBlock, validateCmsPageInput, isReservedSlug, sanitizeSlug, COMPONENT_CATALOG, type CmsPageRecord } from '../src/shared/cmsBuilder.ts';
import { POLICY_PATH_MAP, parsePathToRoute, resolveRedirect, isRouteGone } from '../src/shared/routes.ts';
import { DEFAULT_SITE_CONFIG, validateSiteConfig, sanitizeSafeText, type SiteConfig } from '../src/shared/siteBuilder.ts';
import { supabaseRest, isSupabaseConfigured } from './supabase.ts';
import type { Env } from './types.ts';

type Json = (data: unknown, status?: number, extra?: Record<string,string>) => Response;
type Row = Record<string, any>;
const safeSlug = (s:string) => /^[a-z0-9][a-z0-9-]{1,79}$/.test(s);
const builtinSlugs = new Set(['about','contact','help',...Object.values(POLICY_PATH_MAP).map(p=>p.slice(1))]);
function customSlug(s:string) {
  return safeSlug(s) && !builtinSlugs.has(s) && !isReservedSlug(s) && parsePathToRoute('/'+s).page==='not-found' && !resolveRedirect('/'+s) && !isRouteGone('/'+s);
}
function asPage(r:Row):CmsPageRecord {
  return {id:r.id,slug:r.slug,title:r.title,summary:r.summary||'',status:r.status==='under_review'?'draft':r.status,
    isHomepage:false,builtIn:builtinSlugs.has(r.slug),seoTitle:r.seo_title||'',metaDescription:r.meta_description||'',
    sections:Array.isArray(r.sections)?r.sections:[],version:r.version,createdBy:r.updated_by||'',updatedAt:r.updated_at,
    publishedAt:r.published_at||undefined,trashedAt:r.trashed_at||undefined};
}
function originals():CmsPageRecord[] {
  const s=INITIAL_SETTINGS;
  const result:CmsPageRecord[]=[];
  const make=(slug:string,title:string,summary:string,body:{heading:string;body:string;href?:string;label?:string}[])=>{
    result.push({id:'builtin-'+slug,slug,title,summary,status:'published',isHomepage:false,builtIn:true,
      seoTitle:title+' | NEToday Store',metaDescription:slug.includes('policy')||slug==='terms-and-conditions'?title+' for NEToday Digital Store.':summary||title+' | NEToday Digital Store',
      sections:body.map((b,i)=>({...createCmsBlock('text_block'),id:'builtin-'+slug+'-'+(i+1),title:b.heading,subtitle:b.body,badgeText:'',ctaHref:b.href||'',ctaLabel:b.label||''})),
      version:0,createdBy:'',updatedAt:''});
  };
  make('about','About '+s.storeName,'',[
    {heading:'Our Publishing House',body:s.storeName+' is a digital educational publishing platform crafted and managed by '+s.parentCompany+' in Agartala, Tripura. Our commitment is to publish well-structured competitive exam study materials, syllabus checklists, MCQ practice packs, and executive career templates that remain affordable and accessible on every smartphone.'},
    {heading:'Our Publications',body:'Every paid publication is designed to pass editorial verification with clear source references prior to sale, backed by server-verified Razorpay payments and short-lived watermarked PDF downloads delivered inside your private library.'}
  ]);
  make('contact','Contact Us','',[
    {heading:'Operating Entity',body:s.parentCompany+'\n'+s.address},
    {heading:'Reader Support',body:s.supportEmail+'\nTime zone: Asia/Kolkata (Mon–Sat, 09:30–18:30 IST)',href:'/help',label:'Open Help Centre & Ticket Form'}
  ]);
  make('help','Help Centre','Ask a quick policy question or submit a support ticket for human review on payments, downloads, or refunds.',[]);
  for(const [key,p] of Object.entries(LEGAL_POLICIES)){
    make(POLICY_PATH_MAP[key as keyof typeof POLICY_PATH_MAP].slice(1),p.title,p.updated,p.sections);
  }
  return result;
}
async function listPages(env:Env) {
  const r=await supabaseRest<Row[]>(env,'cms_pages?select=*&order=updated_at.desc&limit=1000');
  if(!r.ok||!r.data) return null;
  const rows=r.data.map(asPage);
  return [...originals().map(p=>rows.find(r=>r.slug===p.slug)||p),...rows.filter(r=>!builtinSlugs.has(r.slug))];
}
export async function loadPublishedCmsPage(env:Env,slug:string):Promise<CmsPageRecord|null> {
  if(!isSupabaseConfigured(env)||!safeSlug(slug)||(!builtinSlugs.has(slug)&&!customSlug(slug))) return null;
  const result=await supabaseRest<Row[]>(env,'cms_pages?slug=eq.'+encodeURIComponent(slug)+'&status=eq.published&trashed_at=is.null&limit=1');
  return result.ok&&result.data?.[0]?asPage(result.data[0]):null;
}
export async function listPublishedCmsSlugs(env:Env) {
  if(!isSupabaseConfigured(env)) return [];
  const r=await supabaseRest<Row[]>(env,'cms_pages?status=eq.published&trashed_at=is.null&select=slug,updated_at&limit=1000');
  return (r.data||[]).filter(p=>customSlug(p.slug)).map(p=>({slug:String(p.slug),lastmod:String(p.updated_at)}));
}
export function cmsAdminRoute(path:string) {
  return path==='/api/admin/cms/pages'||path.startsWith('/api/admin/cms/pages/')||
    ['/api/admin/site/config','/api/admin/site/draft','/api/admin/site/publish','/api/admin/cms/history','/api/admin/cms/workflow/verify','/api/admin/cms/reset'].includes(path)||
    /^\/api\/admin\/site\/revisions\/[^/]+\/restore$/.test(path);
}
const noStore={'Cache-Control':'no-store'};
export async function handleCmsAdmin(request:Request,env:Env,url:URL,json:Json,email:string):Promise<Response> {
  const respond:Json=(data,status=200)=>json(data,status,noStore);
  const fail=(error:string,status=400)=>respond({ok:false,error},status);
  const path=url.pathname,method=request.method;
  if(!path.startsWith('/api/admin/cms/pages')) return siteAdmin(request,env,url,respond,email);
  const pages=await listPages(env);
  if(!pages) return fail('Could not load pages from database.',502);
  if(path==='/api/admin/cms/pages'&&method==='GET') return respond({ok:true,pages});
  const creating=path==='/api/admin/cms/pages'&&method==='POST';
  const m=path.match(/^\/api\/admin\/cms\/pages\/([a-zA-Z0-9_-]+)(?:\/(action|duplicate))?$/);
  const previous=m?pages.find(p=>p.id===m[1]):undefined;
  if(!creating&&!previous) return fail('Page not found.',404);
  const body=method==='POST'&&m?.[2]==='duplicate'?{}:await request.json().catch(()=>null);
  if(!body||typeof body!=='object'||Array.isArray(body)) return fail('Invalid page request.');
  let id=previous?.id||'page-'+crypto.randomUUID(),insert=creating||previous?.version===0,patch:Row;
  const now=new Date().toISOString();
  if(creating||(!m?.[2]&&method==='PUT')){
    if(previous?.status==='trashed') return fail('Restore this page before editing.',409);
    if(previous&&body.expectedVersion!==previous.version) return fail('Page changed. Refresh and try again.',409);
    const raw=body.page;
    if(!raw||typeof raw!=='object'||Array.isArray(raw)) return fail('Invalid page content.');
    if(raw.isHomepage) return fail('Use Website Customizer for the homepage.');
    if(!Array.isArray(raw.sections)||raw.sections.length>30||raw.sections.some((s:any)=>!s||!COMPONENT_CATALOG.some(c=>c.type===s.type))) return fail('Invalid page sections (maximum 30).');
    if(raw.sections.some((s:any)=>typeof s.subtitle==='string'&&s.subtitle.length>600)) return fail('Each section supports up to 600 characters. Add another text block for longer content.');
    const valid=validateCmsPageInput({...raw,isHomepage:false,slug:previous?.slug||raw.slug});
    if(!valid.ok) return fail(valid.error);
    const p=valid.page;
    if(!previous?.builtIn&&!customSlug(p.slug)) return fail('That URL belongs to a protected store page or is invalid.');
    if(pages.some(x=>x.id!==id&&x.slug===p.slug)) return fail('Page URL already exists.',409);
    const status=previous?.builtIn?'published':p.status;
    if(!['draft','published'].includes(status)) return fail('Choose Draft or Published.');
    patch={slug:p.slug,title:p.title,summary:p.summary,status,seo_title:p.seoTitle,meta_description:p.metaDescription,
      is_homepage:false,sections:p.sections,scheduled_publish_at:null,trashed_at:null,published_at:status==='published'?now:null};
  }else if(m?.[2]==='duplicate'&&method==='POST'&&previous){
    if(previous.status==='trashed') return fail('Restore this page before duplicating.',409);
    id='page-'+crypto.randomUUID();insert=true;
    const base=previous.slug.slice(0,60),slug=base+'-copy-'+crypto.randomUUID().slice(0,8);
    patch={slug,title:previous.title.slice(0,130)+' (Copy)',summary:previous.summary,status:'draft',seo_title:previous.seoTitle,
      meta_description:previous.metaDescription,is_homepage:false,sections:previous.sections,scheduled_publish_at:null,trashed_at:null,published_at:null};
  }else if(m?.[2]==='action'&&method==='POST'&&previous){
    if(previous.builtIn) return fail('Existing information and policy pages must stay available. Use Edit to update them.',409);
    const action=body.action;
    if(action==='restore'&&previous.status==='trashed') patch={status:'draft',trashed_at:null,published_at:null};
    else if(previous.status==='trashed') return fail('Restore this page first.',409);
    else if(action==='trash') patch={status:'trashed',trashed_at:now,published_at:null};
    else if(action==='publish') patch={status:'published',published_at:now,trashed_at:null};
    else if(action==='unpublish') patch={status:'draft',published_at:null,trashed_at:null};
    else return fail('Invalid action.');
  }else return fail('Method not allowed.',405);
  const version=insert?1:(previous!.version+1);
  const saved=await supabaseRest<Row[]>(env,insert?'cms_pages':'cms_pages?id=eq.'+encodeURIComponent(id)+'&version=eq.'+previous!.version,
    {method:insert?'POST':'PATCH',body:JSON.stringify({...patch,...(insert?{id}:{}),version,updated_at:now})});
  if(!saved.ok||!saved.data?.[0]) return fail(saved.status===409||saved.ok?'Page changed or URL already exists. Refresh and try again.':'Could not save page to database.',saved.status===409||saved.ok?409:502);
  const page=asPage(saved.data[0]);
  const next=pages.filter(p=>p.id!==page.id&&p.slug!==page.slug);
  return respond({ok:true,page,pages:[page,...next]},insert?201:200);
}

function revisionRecord(r:Row) {
  return {id:r.id,revision:r.revision_number,label:r.label,status:r.status,createdBy:r.created_by_email,createdAt:r.created_at,config:r.config};
}
async function siteAdmin(request:Request,env:Env,url:URL,json:Json,email:string) {
  const fail=(error:string,status=400)=>json({ok:false,error},status);
  const path=url.pathname,method=request.method;
  const [pub,rev,hist]=await Promise.all([
    supabaseRest<{value:SiteConfig}[]>(env,'public_settings?id=eq.site_builder_v1&select=value&limit=1'),
    supabaseRest<Row[]>(env,'site_config_revisions?order=created_at.desc&limit=50'),
    supabaseRest<Row[]>(env,'cms_publish_history?order=created_at.desc&limit=50')
  ]);
  if(!pub.ok||!rev.ok||!hist.ok) return fail('Could not load website configuration.',502);
  const published=pub.data?.[0]?.value||DEFAULT_SITE_CONFIG,revs=rev.data||[],history=hist.data||[];
  const latest=revs[0],draft=latest?.status==='draft'?latest.config:published;
  const workflow={status:latest?.status==='draft'?(history[0]?.action==='verified'&&history[0]?.revision_number===latest.revision_number?'verified':'draft'):'published',version:draft.revision};
  if(method==='GET'&&path==='/api/admin/site/config') return json({ok:true,published,draft,revisions:revs.map(revisionRecord)});
  if(method==='GET'&&path==='/api/admin/cms/history') return json({ok:true,workflow,history:history.map(r=>({id:r.id,revision:r.revision_number,action:r.action,label:r.label,actorEmail:r.actor_email,createdAt:r.created_at}))});
  const restoring=path.match(/^\/api\/admin\/site\/revisions\/([a-zA-Z0-9_-]+)\/restore$/);
  const reset=path==='/api/admin/cms/reset',verify=path==='/api/admin/cms/workflow/verify',publish=path==='/api/admin/site/publish'||!!restoring||reset;
  if(!(method==='PUT'&&path==='/api/admin/site/draft')&&!(method==='POST'&&(publish||verify))) return fail('Method not allowed.',405);
  const body=await request.json().catch(()=>null);
  if(!body||typeof body!=='object') return fail('Invalid website configuration.');
  let config=body.config;
  if(restoring){
    const r=await supabaseRest<Row[]>(env,'site_config_revisions?id=eq.'+encodeURIComponent(restoring[1])+'&limit=1');
    if(!r.ok||!r.data?.[0]) return fail('Revision not found.',404);
    config=r.data[0].config;
  }
  if(reset) config=DEFAULT_SITE_CONFIG;
  const validation=validateSiteConfig(config);
  if(!validation.ok) return fail(validation.error);
  const now=new Date().toISOString(),revision=Math.max(published.revision||1,...revs.map(r=>Number(r.revision_number)||1))+1;
  const next:SiteConfig={...validation.config,revision,updatedAt:now,updatedBy:email};
  const label=sanitizeSafeText(body.label,140,reset?'Reset design':restoring?'Restored revision':publish?'Published website':verify?'Verified draft':'Saved draft');
  const record={id:'rev-'+crypto.randomUUID(),revision_number:revision,status:publish?'published':'draft',label,config:next,created_by_email:email,published_at:publish?now:null};
  // Store revision first; on failure leave the current public site untouched.
  // If public publish fails, retain the attempted revision as a draft.
  const saved=await supabaseRest<Row[]>(env,'site_config_revisions',{method:'POST',body:JSON.stringify({...record,status:'draft',published_at:null})});
  if(!saved.ok||!saved.data?.[0]) return fail('Could not save website revision.',502);
  if(publish){
    const live=await supabaseRest(env,'public_settings?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({id:'site_builder_v1',value:next,updated_at:now})});
    if(!live.ok) return fail('Draft saved, but publishing failed. Please retry.',502);
    const mark=await supabaseRest(env,'site_config_revisions?id=eq.'+record.id,{method:'PATCH',body:JSON.stringify({status:'published',published_at:now})});
    if(!mark.ok) return fail('Site published, but revision history could not be updated. Refresh before retrying.',502);
  }
  if(publish||verify){
    const event=await supabaseRest(env,'cms_publish_history',{method:'POST',body:JSON.stringify({id:'history-'+crypto.randomUUID(),revision_number:revision,action:reset?'reset':restoring?'restored':publish?'published':'verified',label,actor_email:email})});
    if(!event.ok) return fail('Site changes saved, but history logging failed. Refresh before retrying.',502);
  }
  return json({ok:true,draft:next,published:publish?next:published,revisions:[revisionRecord({...record,created_at:now}),...revs.map(revisionRecord)],workflow:{status:publish?'published':verify?'verified':'draft',version:revision}});
}
