/** Production category management and owner-controlled Firebase staff access.
 * Only these routes accept Firebase identities; other Worker APIs retain their
 * existing authentication until their individual authorization is integrated.
 */
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { ALL_PERMISSIONS, DEFAULT_ROLE_MATRIX, type PermissionKey, type RoleMatrix } from '../src/shared/siteBuilder.ts';
import { validateCategoryPayload, wouldCreateCategoryCycle, type ExtendedCategoryRecord } from '../src/shared/productCatalog.ts';
import { isSupabaseConfigured, supabaseRest, verifySupabaseUser, supabaseRpc } from './supabase.ts';
import type { Env, AuthenticatedUser } from './types.ts';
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
async function firebaseIdentity(request: Request): Promise<AuthenticatedUser | null> {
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
export async function handleStoreAdmin(request:Request,env:Env,url:URL,json:Json):Promise<Response|null> {
  const path=url.pathname, method=request.method.toUpperCase();
  const categoryRoute=path==='/api/admin/categories'||path.startsWith('/api/admin/categories/');
  const staffRoute=path==='/api/admin/staff'||path==='/api/admin/rbac/matrix'||path==='/api/admin/security/logs';
  const me=path==='/api/auth/me'&&method==='GET';
  const gatewayRoute=(env.STORE_MODE||'demo').toLowerCase()==='live'&&(path==='/api/admin/payments/settings'||path==='/api/admin/payments/test-connection');
  const productRoute=productAdminRoute(path);
  const mediaRoute=mediaAdminRoute(path);
  const cmsRoute=cmsAdminRoute(path);
  if (!categoryRoute&&!staffRoute&&!me&&!productRoute&&!mediaRoute&&!cmsRoute&&!gatewayRoute) return null;
  if (!isSupabaseConfigured(env)) return json({ok:false,error:'Database connection unavailable.'},503);
  const actor=await actorFor(request,env);
  if (!actor) return json({ok:false,error:'Sign in with your verified account.'},401);
  if(gatewayRoute){
    if(actor.role!=='super_admin')return json({ok:false,error:'Super Admin access required.'},403);
    if(path.endsWith('/test-connection')&&method==='POST')return testLiveGateway(env,json);
    if(path.endsWith('/settings')&&method==='GET')return json(gatewaySettings(env));
    return json({ok:false,error:'Live checkout remains disabled pending end-to-end payment and PDF delivery verification.'},409);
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
