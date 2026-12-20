/**
 * Pure Fetch API client for Supabase PostgreSQL (PostgREST), Auth, and Private Storage.
 * Strictly server-side: never expose SUPABASE_SERVICE_ROLE_KEY to the browser.
 */

import type { AuthenticatedUser, Env } from './types.ts';

function baseUrl(env: Env): string {
  return (env.SUPABASE_URL || '').replace(/\/$/, '');
}

function serviceHeaders(env: Env): Record<string, string> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY || '';
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
}

export function isSupabaseConfigured(env: Env): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

/**
 * Verify incoming Authorization: Bearer <supabase_jwt> and look up authoritative role.
 */
export async function verifySupabaseUser(request: Request, env: Env): Promise<AuthenticatedUser | null> {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || !isSupabaseConfigured(env)) return null;

  const res = await fetch(`${baseUrl(env)}/auth/v1/user`, {
    headers: {
      apikey: env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '',
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) return null;

  const user = (await res.json()) as {
    id?: string;
    email?: string;
    email_confirmed_at?: string | null;
  };
  if (!user.id || !user.email) return null;

  let role = 'customer';
  const roleRes = await fetch(
    `${baseUrl(env)}/rest/v1/user_roles?user_id=eq.${encodeURIComponent(user.id)}&select=role&limit=1`,
    { headers: serviceHeaders(env) }
  );
  if (roleRes.ok) {
    const rows = (await roleRes.json()) as { role?: string }[];
    if (rows[0]?.role) role = rows[0].role;
  }

  return {
    id: user.id,
    email: user.email,
    emailConfirmed: Boolean(user.email_confirmed_at),
    role,
  };
}

export function isStaffRole(role: string): boolean {
  return [
    'super_admin',
    'admin',
    'product_editor',
    'content_reviewer',
    'marketing_manager',
    'customer_support',
    'finance_manager',
  ].includes(role);
}

export async function supabaseRest<T>(
  env: Env,
  path: string,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  if (!isSupabaseConfigured(env)) {
    return { ok: false, status: 503, data: null, error: 'Supabase not configured' };
  }
  const res = await fetch(`${baseUrl(env)}/rest/v1/${path}`, {
    ...init,
    headers: {
      ...serviceHeaders(env),
      Prefer: 'return=representation',
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    return { ok: false, status: res.status, data: null, error: text || `HTTP ${res.status}` };
  }
  if (res.status === 204) return { ok: true, status: 204, data: null };
  const data = (await res.json()) as T;
  return { ok: true, status: res.status, data };
}

export async function supabaseRpc<T>(
  env: Env,
  fnName: string,
  params: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  return supabaseRest<T>(env, `rpc/${fnName}`, {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

/**
 * Create a short-lived signed download URL from Supabase private storage (`paid-pdfs`).
 * Large PDF bytes stream directly from Supabase Storage CDN, never through the Worker!
 */
export async function createSignedDownloadUrl(
  env: Env,
  bucket: string,
  storagePath: string,
  expiresInSeconds = 480
): Promise<{ ok: boolean; signedUrl?: string; error?: string }> {
  if (!isSupabaseConfigured(env)) {
    return { ok: false, error: 'Supabase storage not configured' };
  }
  const safePath = storagePath.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`${baseUrl(env)}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${safePath}`, {
    method: 'POST',
    headers: serviceHeaders(env),
    body: JSON.stringify({ expiresIn: expiresInSeconds }),
  });
  if (!res.ok) {
    return { ok: false, error: `Failed to sign download URL (HTTP ${res.status})` };
  }
  const data = (await res.json()) as { signedURL?: string };
  if (!data.signedURL) {
    return { ok: false, error: 'Supabase did not return signedURL' };
  }
  const fullUrl = data.signedURL.startsWith('http')
    ? data.signedURL
    : `${baseUrl(env)}/storage/v1${data.signedURL}`;
  return { ok: true, signedUrl: fullUrl };
}

/**
 * Generate a direct authenticated upload URL so admins upload large PDFs straight to Supabase.
 */
export async function createSignedUploadUrl(
  env: Env,
  bucket: string,
  storagePath: string
): Promise<{ ok: boolean; uploadUrl?: string; token?: string; path?: string; error?: string }> {
  if (!isSupabaseConfigured(env)) {
    return { ok: false, error: 'Supabase storage not configured' };
  }
  const safePath = storagePath.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`${baseUrl(env)}/storage/v1/object/upload/sign/${encodeURIComponent(bucket)}/${safePath}`, {
    method: 'POST',
    headers: serviceHeaders(env),
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    return { ok: false, error: `Failed to create signed upload URL (HTTP ${res.status})` };
  }
  const data = (await res.json()) as { url?: string; token?: string };
  const fullUrl = data.url?.startsWith('http')
    ? data.url
    : `${baseUrl(env)}/storage/v1${data.url || ''}`;
  return { ok: true, uploadUrl: fullUrl, token: data.token, path: storagePath };
}
