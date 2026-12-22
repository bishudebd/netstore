# NEToday Store — Deployment & Production Readiness Guide
**Parent brand:** NEToday.in | **Managed and developed by:** BorokFy Technologies (`https://store.netoday.in`)
**Currency:** INR | **Time zone:** Asia/Kolkata

## 1. Architecture Overview
- **Frontend & SSR:** React 19 + Vite 8 with shared pure-TypeScript URL routing, SEO metadata, JSON-LD, XML sitemap, and server-side HTML rendering (`src/shared/*.ts`).
- **Preview / Node Runtime:** `server.ts` (Express + Vite dev middleware on port 3000; production static serving from `dist/`).
- **Edge Production Runtime:** Cloudflare Workers (`worker/index.ts` + `wrangler.jsonc`) with `not_found_handling: "none"` and `run_worker_first: true` so every public URL receives full SSR HTML, self-referencing canonicals, real HTTP 404/410 status codes, and permanent HTTP 301 redirects.

## 2. Local Development
1. Copy `.env.example` to `.env` (never commit `.env` to Git).
2. Install dependencies: `npm install`
3. Start the full-stack server (port 3000): `npm run dev`
4. Run type-checking and production build: `npm run lint && npm run build`

## 3. Supabase Database Migrations (`0001`–`0005`)
Run migrations **in order** inside the Supabase SQL Editor or via Supabase CLI (`supabase db push`):
1. `supabase/migrations/0001_initial_schema.sql` — Core commerce, RBAC enum, orders, entitlements, and atomic RPCs.
2. `supabase/migrations/0002_rls_and_storage.sql` — Row-Level Security policies and `paid-pdfs` / `sample-previews` storage buckets.
3. `supabase/migrations/0003_performance_indexes.sql` — Query performance indexes.
4. `supabase/migrations/0004_master_commerce_tables.sql` — Additive extension for RBAC catalog tables, product images/versions/categories, carts, moderated reviews, blog posts, SEO metadata, 301/410 redirects, homepage sections, media library, support threads, integration settings, notifications, download tokens, payment webhooks, and scheduled jobs (all with RLS enabled).
5. `supabase/migrations/0005_digital_file_sources.sql` — Adds `source_type`, `external_url`, and `original_file_name` columns to `public.digital_files` and updates `consume_download_entitlement`.
6. Optionally run `supabase/seed.sql` in staging only.
7. Bootstrap your first Super Admin once after signing up in Supabase Auth (see bottom of `0002_rls_and_storage.sql`).

## 4. Cloudflare Workers & Optional Private R2 Bucket
1. Authenticate Wrangler: `npx wrangler login`
2. Review `wrangler.jsonc`:
   - `SITE_URL` / `APP_URL` set to `"https://store.netoday.in"`.
   - `not_found_handling: "none"` and `run_worker_first: true` enabled so Workers SSR runs first for every route.
3. **(Optional) Create Private Cloudflare R2 Bucket for Paid PDFs:**
   ```bash
   npx wrangler r2 bucket create netoday-private-pdfs
   ```
   Uncomment the `r2_buckets` block in `wrangler.jsonc` (`binding: "PDF_BUCKET"`, `bucket_name: "netoday-private-pdfs"`). Never make this bucket public — staff upload via `POST /api/r2/upload` (MIME `application/pdf`, max 25 MB) and buyers download only via short-lived HMAC-signed entitlement links.
4. **Configure Cloudflare Secrets** (never commit secrets or prefix private keys with `VITE_`):
   ```bash
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_PUBLISHABLE_KEY
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   npx wrangler secret put RAZORPAY_KEY_ID
   npx wrangler secret put RAZORPAY_KEY_SECRET
   npx wrangler secret put RAZORPAY_WEBHOOK_SECRET
   npx wrangler secret put DOWNLOAD_TOKEN_SECRET
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put TURNSTILE_SECRET_KEY
   npx wrangler secret put CRON_SECRET
   npx wrangler secret put GEMINI_API_KEY
   ```
   *(Note: `DOWNLOAD_SIGNING_SECRET` is only used by the optional Node/Express preview server `server.ts`, not the Cloudflare Worker.)*
5. **Automatic GitHub CI/CD (Cloudflare Workers Builds):**
   Connect your GitHub repository in **Cloudflare Dashboard → Workers & Pages → `netstore` → Settings → Builds** using:
   | Setting | Exact Value |
   | --- | --- |
   | Production branch | `main` |
   | Root directory | `/` |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` |
   | Non-production branch deploy command | `npx wrangler versions upload` |
   | Output directory (via `wrangler.jsonc`) | `./dist` |
   | Node.js version (via `.nvmrc` / Build env) | `22` |
   | Build watch paths | `*` (default) |

   Do **not** add a `build.command` block to `wrangler.jsonc`, or Wrangler will build twice on every push. Every push to `main` automatically builds `./dist`, updates static assets & `sw.js`, and deploys `worker/index.ts`. `.github/workflows/ci.yml` runs zero-secret typecheck, build, and Worker bundle checks on every PR and push.
6. Manual CLI deploy (optional):
   ```bash
   npm run cf:deploy
   ```
7. Attach the custom domain `store.netoday.in` under **Cloudflare Dashboard → Workers & Pages → Settings → Domains & Routes**.

## 5. Razorpay Payments & Webhooks (Test → Live)
1. Start with `RAZORPAY_MODE="test"` and test API keys.
2. Register webhook URL in Razorpay Dashboard:
   - `https://store.netoday.in/api/webhooks/razorpay`
   - Events: `payment.captured`, `payment.failed`, `refund.processed`
3. Verify HMAC webhook signature validation, duplicate webhook idempotency, and amount-in-paise matching before switching `RAZORPAY_MODE` and `STORE_MODE` to `"live"`.

## 6. Email, Turnstile & Analytics
- **Resend / Transactional Email:** Configure `RESEND_API_KEY` (or `APPS_SCRIPT_EMAIL_WEBHOOK_URL`) and verified sender `EMAIL_FROM` (`no-reply@netoday.in`). Never attach paid PDFs directly to emails — always link to `Account → My Downloads`.
- **Cloudflare Turnstile:** Set `PUBLIC_TURNSTILE_SITE_KEY` (public) and `TURNSTILE_SECRET_KEY` (secret) to protect login, signup, and contact forms.
- **Google Analytics & Search Console:** Set `VITE_GA4_MEASUREMENT_ID` / `PUBLIC_GA_MEASUREMENT_ID` and `VITE_GSC_VERIFICATION` once ready.
- **Preview Indexing Protection:** Preview hosts (`localhost`, `*.run.app`, `*.workers.dev`, `*.pages.dev`) automatically send `X-Robots-Tag: noindex, nofollow`. Only `store.netoday.in` / `netoday.in` are indexable.

## 7. Security & Firebase Notes
- Existing `firebase-applet-config.json` and `firestore.rules` remain intact for AI Studio preview persistence.
- `server.ts` `/api/seo/redirects` write endpoint allows preview testing inside AI Studio; **enforce authenticated staff RBAC** (matching `worker/index.ts` `isStaffRole`) before exposing the Express server directly to public production traffic.
- `Content-Security-Policy-Report-Only` is enabled to monitor asset loading before tightening to enforcing `Content-Security-Policy`.
- Embed Noto Sans Unicode `.ttf` fonts in `src/server/pdfEngine.ts` if rendering Bengali, Hindi, or Kokborok text directly inside watermarked PDFs.

## 8. Honest Production-Readiness Checklist
- [ ] Run Supabase migrations `0001`–`0004` and verify RLS with a non-admin test user.
- [ ] Configure live Razorpay keys, webhook secret, and verify end-to-end payment + refund.
- [ ] Provision private R2 bucket (or Supabase private `paid-pdfs` bucket) and upload real PDFs.
- [ ] Configure Resend + verified DKIM/SPF DNS records for `netoday.in`.
- [ ] Configure Cloudflare Turnstile keys.
- [ ] Require staff authentication on Express `POST /api/seo/redirects` if self-hosting Node.
- [ ] Verify legal policies (`Privacy`, `Terms`, `Refund`, `Delivery`, `Copyright`, `Cookie`, `Grievance`) with qualified legal counsel.
- [ ] Enable GST in Admin → Settings only after obtaining valid GST registration.
- [ ] Set up Google Search Console property for `https://store.netoday.in` and submit `https://store.netoday.in/sitemap.xml`.
