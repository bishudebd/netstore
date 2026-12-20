/**
 * Strongly typed Cloudflare Worker bindings & runtime interfaces.
 * Keeps `worker/` self-contained with zero experimental packages.
 */

export interface WorkerFetcher {
  fetch(input: Request | string | URL, init?: RequestInit): Promise<Response>;
}

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface WorkerScheduledController {
  cron: string;
  scheduledTime: number;
}

export interface R2ObjectBody {
  key: string;
  size: number;
  etag: string;
  body: ReadableStream<Uint8Array>;
  httpMetadata?: { contentType?: string; cacheControl?: string };
}

export interface R2Bucket {
  get(key: string): Promise<R2ObjectBody | null>;
  put(
    key: string,
    value: ArrayBuffer | ReadableStream<Uint8Array> | string,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }
  ): Promise<{ key: string; size: number }>;
  delete(key: string): Promise<void>;
}

export interface Env {
  // Static assets binding from wrangler.jsonc
  ASSETS: WorkerFetcher;

  // Optional Cloudflare R2 private PDF bucket binding (uncomment in wrangler.jsonc to activate)
  PDF_BUCKET?: R2Bucket;

  // Public vars
  STORE_MODE?: string; // 'demo' | 'test' | 'live'
  RAZORPAY_MODE?: string; // 'test' | 'live'
  SITE_URL?: string;
  APP_URL?: string;
  EMAIL_FROM?: string;
  SUPABASE_PRIVATE_BUCKET?: string;
  SUPABASE_PREVIEW_BUCKET?: string;
  PUBLIC_TURNSTILE_SITE_KEY?: string;
  PUBLIC_GA_MEASUREMENT_ID?: string;
  VITE_GSC_VERIFICATION?: string;

  // Encrypted Secrets (`wrangler secret put ...`)
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  GEMINI_API_KEY?: string;
  EMAIL_PROVIDER_API_KEY?: string;
  RESEND_API_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  DOWNLOAD_TOKEN_SECRET?: string;
  CRON_SECRET?: string;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  emailConfirmed: boolean;
  role: string;
}
