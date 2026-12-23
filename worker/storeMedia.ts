/** Store owner public image library; never uses the private paid PDF bucket. */
import { detectSafeImageMime, extForMime, MAX_MEDIA_UPLOAD_BYTES } from '../src/shared/cmsBuilder.ts';
import { sanitizeSafeText } from '../src/shared/productCatalog.ts';
import { supabaseRest } from './supabase.ts';
import type { Env, AuthenticatedUser } from './types.ts';
const ROOT='/api/admin/cms/media',BUCKET='sample-previews';
type Row=Record<string,any>;
type Json=(data:unknown,status?:number,headers?:Record<string,string>)=>Response;
const categories=['banner','logo','product_cover','general'];
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const mediaAdminRoute=(p:string)=>p===ROOT||p.startsWith(ROOT+'/');
const err=(json:Json,error:string,status=400)=>json({ok:false,error},status);
const base=(env:Env)=>env.SUPABASE_URL!.replace(/\/$/,'');
const objectUrl=(env:Env,key:string)=>base(env)+'/storage/v1/object/public/'+BUCKET+'/'+key.split('/').map(encodeURIComponent).join('/');
const managed=(r:Row)=>r.storage_provider==='supabase'&&r.bucket===BUCKET&&String(r.object_key).startsWith('media/');
const item=(env:Env,r:Row)=>({id:r.id,fileName:r.filename,storageKey:r.object_key,url:objectUrl(env,r.object_key),mimeType:r.mime_type,sizeBytes:Number(r.size_bytes||0),altText:r.alt_text||'',category:r.category||'general',uploadedBy:'Store admin',createdAt:r.created_at,updatedAt:r.created_at,usageRefs:Array.isArray(r.usage_refs)?r.usage_refs:[]});
async function list(env:Env){
 const r=await supabaseRest<Row[]>(env,'media_library?is_public=eq.true&visibility=eq.public&bucket=eq.'+BUCKET+'&storage_provider=eq.supabase&order=created_at.desc&limit=500');
 if(!r.ok||!r.data)throw Error('Media catalogue read failed');
 return r.data.filter(managed);
}
export async function handleMediaAdmin(req:Request,env:Env,url:URL,json:Json,actor:AuthenticatedUser):Promise<Response>{
 if(actor.role!=='super_admin')return err(json,'Super Admin access required.',403);
 try{
  const method=req.method.toUpperCase(),path=url.pathname;
  if(path===ROOT&&method==='GET')return json({ok:true,items:(await list(env)).map(r=>item(env,r))});
  if(path===ROOT&&method==='POST'){
   if(Number(req.headers.get('Content-Length')||0)>8*1024*1024)return err(json,'Image exceeds 5 MB.',413);
   // Limit encoded payload to keep Workers memory bounded.
   const text=await req.text();if(text.length>8*1024*1024)return err(json,'Image exceeds 5 MB.',413);
   const b=JSON.parse(text) as Row;
   if(!b||typeof b!=='object'||typeof b.dataBase64!=='string')return err(json,'Select a valid image.');
   const data=b.dataBase64.match(/^data:image\/(?:png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
   if(!data||data[1].length>Math.ceil(MAX_MEDIA_UPLOAD_BYTES/3)*4)return err(json,'Invalid or oversized image.');
   const bytes=Uint8Array.from(atob(data[1]),x=>x.charCodeAt(0));
   const mime=detectSafeImageMime(bytes);
   if(!mime||mime==='image/gif'||!bytes.length||bytes.length>MAX_MEDIA_UPLOAD_BYTES)return err(json,'Choose a valid PNG, JPEG or WebP image under 5 MB.');
   const old=typeof b.replaceId==='string'?(await list(env)).find(r=>r.id===b.replaceId):undefined;
   if(b.replaceId&&!old)return err(json,'Image to replace not found.',404);
   if(old&&old.mime_type!==mime)return err(json,'Replacement must use the original image format.');
   const filename=sanitizeSafeText(b.fileName,120).replace(/[^a-zA-Z0-9. _-]/g,'-')||'image.'+extForMime(mime);
   const key=old?.object_key||'media/'+crypto.randomUUID()+'.'+extForMime(mime);
   const secret=env.SUPABASE_SERVICE_ROLE_KEY!;
   const storage=await fetch(base(env)+'/storage/v1/object/'+BUCKET+'/'+key.split('/').map(encodeURIComponent).join('/'),{
      method:'POST',headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':mime,'x-upsert':old?'true':'false','Cache-Control':'no-cache'},body:bytes
   });
   if(!storage.ok)return err(json,'Image storage upload failed.',502);
   const patch={filename,storage_provider:'supabase',bucket:BUCKET,object_key:key,storage_key:key,mime_type:mime,size_bytes:bytes.length,visibility:'public',is_public:true,alt_text:sanitizeSafeText(b.altText,180),category:categories.includes(b.category)?b.category:'general'};
   const saved=await supabaseRest<Row[]>(env,old?'media_library?id=eq.'+old.id:'media_library',{method:old?'PATCH':'POST',body:JSON.stringify(patch)});
   if(!saved.ok||!saved.data?.[0])return err(json,'Image was uploaded but could not be registered. Retry.',502);
   return json({ok:true,item:item(env,saved.data[0]),items:(await list(env)).map(r=>item(env,r))},old?200:201);
  }
  const id=path.slice(ROOT.length+1);
  if(!uuid.test(id))return err(json,'Invalid media ID.',404);
  const old=(await list(env)).find(r=>r.id===id);
  if(!old)return err(json,'Image not found.',404);
  let patch:Row;
  if(method==='PATCH'){
    const b=await req.json().catch(()=>null) as Row|null;
    if(!b)return err(json,'Invalid media metadata.');
    patch={};if(typeof b.altText==='string')patch.alt_text=sanitizeSafeText(b.altText,180);
    if(categories.includes(b.category))patch.category=b.category;
    if(!Object.keys(patch).length)return err(json,'No valid media changes.');
  }else if(method==='DELETE'){
    // Remove from the picker, preserving existing public URLs in product and CMS content.
    patch={is_public:false};
  }else return err(json,'Unsupported media action.',405);
  const saved=await supabaseRest<Row[]>(env,'media_library?id=eq.'+id,{method:'PATCH',body:JSON.stringify(patch)});
  if(!saved.ok||!saved.data?.length)return err(json,'Could not update media library.',502);
  return json({ok:true,items:(await list(env)).map(r=>item(env,r))});
 }catch{return err(json,'Media service temporarily unavailable. Please retry.',503);}
}
