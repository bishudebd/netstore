/**
 * Typed client helpers for Phase 3 Digital Product Management, Hierarchical
 * Categories, Private File Versioning (with upload progress), Verification
 * Centre, Idempotent Entitlements, Customer Digital Library, and Analytics.
 */
import type { User } from './firebase';
import { buildAdminPdfHeaders } from '../components/AdminPdfSourcePanel';
import { resolvePdfImportSource, readVerifiedPdfBytes, sanitizePdfFileName, PdfImportError } from '../shared/pdfSource';
import type {
  DownloadAuditRecord,
  ExtendedCategoryRecord,
  ExtendedProductRecord,
  ManagedEntitlement,
  ProductAnalyticsSummary,
  ProductFileRecord,
  ProductVerificationChecklist,
  ProductVerificationRecord,
  ProductVersionRecord,
  SuspiciousActivityAlert,
  VerificationWorkflowStatus,
} from '../shared/productCatalog';

async function adminHeaders(user: User | null, extra?: Record<string, string>) {
  const base = await buildAdminPdfHeaders(user, extra);
  if (user?.email) base['X-Actor-Email'] = user.email;
  return base;
}

export async function fetchPublicProducts(params?: {
  category?: string;
  search?: string;
  filter?: string;
  sort?: string;
}, requireFresh = false): Promise<ExtendedProductRecord[]> {
  try {
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.search) qs.set('search', params.search);
    if (params?.filter) qs.set('filter', params.filter);
    if (params?.sort) qs.set('sort', params.sort);
    const res = await fetch(`/api/products${qs.toString() ? `?${qs}` : ''}`, requireFresh ? { cache: 'no-store', signal: AbortSignal.timeout(15000) } : undefined);
    if (!res.ok) throw new Error('Could not load products.');
    const data = (await res.json()) as { ok?: boolean; products?: ExtendedProductRecord[] };
    if (!data.ok || !Array.isArray(data.products)) throw new Error('Invalid catalogue response.');
    return data.products;
  } catch (error) {
    if (requireFresh) throw error;
    return [];
  }
}

export async function fetchPublicCategories(requireFresh = false): Promise<ExtendedCategoryRecord[]> {
  try {
    const res = await fetch('/api/categories', requireFresh ? { cache: 'no-store', signal: AbortSignal.timeout(15000) } : undefined);
    if (!res.ok) throw new Error('Could not load categories.');
    const data = (await res.json()) as { ok?: boolean; categories?: ExtendedCategoryRecord[] };
    if (!data.ok || !Array.isArray(data.categories)) throw new Error('Invalid category response.');
    return data.categories;
  } catch (error) {
    if (requireFresh) throw error;
    return [];
  }
}

export async function fetchCustomerLibrary(
  userId: string,
  email: string
): Promise<{ ok: boolean; entitlements: ManagedEntitlement[]; downloadLogs: DownloadAuditRecord[] }> {
  try {
    const res = await fetch(
      `/api/customer/library?userId=${encodeURIComponent(userId)}&email=${encodeURIComponent(email)}`,
      {
        headers: {
          'X-Customer-Uid': userId,
          'X-Customer-Email': email,
        },
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      entitlements?: ManagedEntitlement[];
      downloadLogs?: DownloadAuditRecord[];
    };
    if (!res.ok || !data.ok) return { ok: false, entitlements: [], downloadLogs: [] };
    return {
      ok: true,
      entitlements: data.entitlements || [],
      downloadLogs: data.downloadLogs || [],
    };
  } catch {
    return { ok: false, entitlements: [], downloadLogs: [] };
  }
}

export async function fetchAdminProducts(
  user: User | null,
  status = 'all',
  search = ''
): Promise<{ ok: boolean; products: ExtendedProductRecord[]; requireVerificationBeforePublish: boolean; error?: string }> {
  const headers = await adminHeaders(user);
  const qs = new URLSearchParams({ includeDeleted: '1', status });
  if (search.trim()) qs.set('search', search.trim());
  const res = await fetch(`/api/admin/products?${qs}`, { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    products?: ExtendedProductRecord[];
    requireVerificationBeforePublish?: boolean;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return {
      ok: false,
      products: [],
      requireVerificationBeforePublish: true,
      error: data.error || 'Could not load products.',
    };
  }
  return {
    ok: true,
    products: data.products || [],
    requireVerificationBeforePublish: data.requireVerificationBeforePublish !== false,
  };
}

export async function fetchProductAnalytics(
  user: User | null
): Promise<{ ok: boolean; analytics?: ProductAnalyticsSummary; alerts: SuspiciousActivityAlert[] }> {
  const headers = await adminHeaders(user);
  const res = await fetch('/api/admin/products/analytics', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    analytics?: ProductAnalyticsSummary;
    alerts?: SuspiciousActivityAlert[];
  };
  if (!res.ok || !data.ok) return { ok: false, alerts: [] };
  return { ok: true, analytics: data.analytics, alerts: data.alerts || [] };
}

export async function saveAdminProduct(
  user: User | null,
  payload: Partial<ExtendedProductRecord>,
  existingId?: string
): Promise<{ ok: boolean; product?: ExtendedProductRecord; error?: string }> {
  const headers = await adminHeaders(user, { 'Content-Type': 'application/json' });
  const url = existingId ? `/api/admin/products/${encodeURIComponent(existingId)}` : '/api/admin/products';
  const res = await fetch(url, {
    method: existingId ? 'PUT' : 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    product?: ExtendedProductRecord;
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Failed to save product.' };
  return { ok: true, product: data.product };
}

export async function duplicateAdminProduct(
  user: User | null,
  productId: string
): Promise<{ ok: boolean; product?: ExtendedProductRecord; error?: string }> {
  const headers = await adminHeaders(user, { 'Content-Type': 'application/json' });
  const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/duplicate`, {
    method: 'POST',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    product?: ExtendedProductRecord;
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Could not duplicate product.' };
  return { ok: true, product: data.product };
}

export async function performAdminProductAction(
  user: User | null,
  productId: string,
  action: 'archive' | 'delete' | 'restore' | 'publish' | 'unpublish' | 'toggle-featured' | 'schedule' | 'submit-review',
  extra?: Record<string, unknown>
): Promise<{ ok: boolean; product?: ExtendedProductRecord; error?: string }> {
  const headers = await adminHeaders(user, { 'Content-Type': 'application/json' });
  const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/action`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action, ...(extra || {}) }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    product?: ExtendedProductRecord;
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Action failed.' };
  return { ok: true, product: data.product };
}

export async function bulkAdminProductAction(
  user: User | null,
  ids: string[],
  action: 'publish' | 'unpublish' | 'archive' | 'delete' | 'restore' | 'feature' | 'unfeature'
): Promise<{ ok: boolean; updatedCount?: number; error?: string }> {
  const headers = await adminHeaders(user, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/products/bulk', {
    method: 'POST',
    headers,
    body: JSON.stringify({ ids, action }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    updatedCount?: number;
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Bulk operation failed.' };
  return { ok: true, updatedCount: data.updatedCount };
}

/**
 * Uploads a main or free sample PDF with live progress reporting.
 */
export async function uploadProductPdfWithProgress(
  user: User | null,
  productId: string,
  file: File,
  opts: {
    kind: 'main_pdf' | 'sample_pdf';
    version: string;
    changeNotes?: string;
    updateEligible?: boolean;
    onProgress?: (percent: number) => void;
  }
): Promise<{ ok: boolean; file?: ProductFileRecord; product?: ExtendedProductRecord; error?: string }> {
  const headers = await adminHeaders(user, {
    'Content-Type': opts.kind==='main_pdf' && /\.zip$/i.test(file.name) ? 'application/zip' : 'application/pdf',
    'X-File-Name': file.name,
  });
  const qs = new URLSearchParams({
    kind: opts.kind,
    fileName: file.name,
    version: opts.version || '1.0',
    changeNotes: opts.changeNotes || '',
    updateEligible: String(opts.updateEligible !== false),
  });

  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/admin/products/${encodeURIComponent(productId)}/files/upload?${qs}`);
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && opts.onProgress) {
        opts.onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}') as {
          ok?: boolean;
          file?: ProductFileRecord;
          product?: ExtendedProductRecord;
          error?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && data.ok) {
          resolve({ ok: true, file: data.file, product: data.product });
        } else {
          resolve({ ok: false, error: data.error || `Upload failed (${xhr.status}).` });
        }
      } catch {
        resolve({ ok: false, error: 'Malformed response during PDF upload.' });
      }
    };
    xhr.onerror = () => resolve({ ok: false, error: 'Network error uploading PDF.' });
    xhr.send(file);
  });
}

/** Import an external PDF as a private version, never as a raw delivery URL. */
export async function importProductPdfFromLink(
  user: User | null,
  productId: string,
  sourceUrl: string,
  fileName: string,
  opts: {kind:'main_pdf'|'sample_pdf';version:string;changeNotes?:string;updateEligible?:boolean;onProgress?:(percent:number)=>void}
): Promise<{ok:boolean;file?:ProductFileRecord;product?:ExtendedProductRecord;error?:string}>{
  const source=resolvePdfImportSource(sourceUrl);
  if(!source.ok)return {ok:false,error:source.error};
  const name=sanitizePdfFileName(fileName.trim()||source.fileName);
  try{
    if(source.provider){
      const headers=await adminHeaders(user,{'Content-Type':'application/json'});
      const qs=new URLSearchParams({kind:opts.kind,version:opts.version||'1.0',changeNotes:opts.changeNotes||'',updateEligible:String(opts.updateEligible!==false)});
      const response=await fetch(`/api/admin/products/${encodeURIComponent(productId)}/files/import?${qs}`,{
        method:'POST',headers,body:JSON.stringify({url:source.url,fileName:name})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok||!data.ok)return {ok:false,error:data.error||'PDF link import failed.'};
      return {ok:true,file:data.file,product:data.product};
    }
    // For arbitrary HTTPS hosts, only the admin browser can retrieve CORS-enabled
    // content. No privileged Worker proxy, no credentials or referrer.
    const remote=await fetch(source.url,{method:'GET',mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
    if(!remote.ok)return {ok:false,error:'File not accessible. Use a direct, public downloadable PDF link.'};
    const bytes=await readVerifiedPdfBytes(remote);
    const file=new File([bytes],name,{type:'application/pdf'});
    return await uploadProductPdfWithProgress(user,productId,file,opts);
  }catch(e){
    return {ok:false,error:e instanceof PdfImportError?e.message:'Could not retrieve the PDF. Direct links must allow browser downloads (CORS); otherwise download the file and use Upload PDF.'};
  }
}

export async function fetchProductVersions(
  user: User | null,
  productId: string
): Promise<{ ok: boolean; versions: ProductVersionRecord[]; files: ProductFileRecord[] }> {
  const headers = await adminHeaders(user);
  const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/versions`, { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    versions?: ProductVersionRecord[];
    files?: ProductFileRecord[];
  };
  if (!res.ok || !data.ok) return { ok: false, versions: [], files: [] };
  return { ok: true, versions: data.versions || [], files: data.files || [] };
}

export async function rollbackProductVersion(
  user: User | null,
  productId: string,
  versionId: string
): Promise<{ ok: boolean; product?: ExtendedProductRecord; error?: string }> {
  const headers = await adminHeaders(user, { 'Content-Type': 'application/json' });
  const res = await fetch(
    `/api/admin/products/${encodeURIComponent(productId)}/versions/${encodeURIComponent(versionId)}/rollback`,
    { method: 'POST', headers }
  );
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    product?: ExtendedProductRecord;
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Rollback failed.' };
  return { ok: true, product: data.product };
}

export type EnrichedVerificationItem = ProductVerificationRecord & {
  productSlug: string;
  productPricePaise: number;
  productRegularPricePaise: number;
  productIsFree: boolean;
  hasPdfAttached: boolean;
  fileSize: string;
  version: string;
};

export async function fetchProductVerifications(
  user: User | null
): Promise<{ ok: boolean; items: EnrichedVerificationItem[]; error?: string }> {
  const headers = await adminHeaders(user);
  const res = await fetch('/api/admin/product-verifications', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    items?: EnrichedVerificationItem[];
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, items: [], error: data.error || 'Could not load verification queue.' };
  return { ok: true, items: data.items || [] };
}

export async function updateProductVerification(
  user: User | null,
  productId: string,
  payload: {
    status?: VerificationWorkflowStatus;
    reviewerNotes?: string;
    checklist?: ProductVerificationChecklist;
  }
): Promise<{ ok: boolean; verification?: ProductVerificationRecord; error?: string }> {
  const headers = await adminHeaders(user, { 'Content-Type': 'application/json' });
  const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/verification`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    verification?: ProductVerificationRecord;
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Could not update verification status.' };
  return { ok: true, verification: data.verification };
}

export async function fetchAdminCategories(
  user: User | null
): Promise<{ ok: boolean; categories: ExtendedCategoryRecord[]; error?: string }> {
  const headers = await adminHeaders(user);
  const res = await fetch('/api/admin/categories', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    categories?: ExtendedCategoryRecord[];
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, categories: [], error: data.error || 'Could not load categories.' };
  return { ok: true, categories: data.categories || [] };
}

export async function saveAdminCategory(
  user: User | null,
  payload: Partial<ExtendedCategoryRecord>,
  existingId?: string
): Promise<{ ok: boolean; category?: ExtendedCategoryRecord; error?: string }> {
  const headers = await adminHeaders(user, { 'Content-Type': 'application/json' });
  const url = existingId ? `/api/admin/categories/${encodeURIComponent(existingId)}` : '/api/admin/categories';
  const res = await fetch(url, {
    method: existingId ? 'PUT' : 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    category?: ExtendedCategoryRecord;
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Could not save category.' };
  return { ok: true, category: data.category };
}

export async function performAdminCategoryAction(
  user: User | null,
  categoryId: string,
  action: 'delete' | 'restore' | 'toggle-visibility' | 'toggle-featured'
): Promise<{ ok: boolean; category?: ExtendedCategoryRecord; error?: string }> {
  const headers = await adminHeaders(user, { 'Content-Type': 'application/json' });
  const res = await fetch(`/api/admin/categories/${encodeURIComponent(categoryId)}/action`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    category?: ExtendedCategoryRecord;
    error?: string;
  };
  if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Category action failed.' };
  return { ok: true, category: data.category };
}

export async function reorderAdminCategories(
  user: User | null,
  orderedIds: string[]
): Promise<{ ok: boolean }> {
  const headers = await adminHeaders(user, { 'Content-Type': 'application/json' });
  const res = await fetch('/api/admin/categories/reorder', {
    method: 'POST',
    headers,
    body: JSON.stringify({ orderedIds }),
  });
  return { ok: res.ok };
}
