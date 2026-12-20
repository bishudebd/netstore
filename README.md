# NEToday Digital Store — Cloudflare Workers & Supabase Production Guide

**Brand:** NEToday Digital Store  
**Managed by:** BorokFy Technologies (`https://store.netoday.in`)  
**Framework:** React 19 + Vite 8 + TypeScript + Tailwind CSS v4 (deployed with Cloudflare Workers Static Assets — no Next.js experimental adapters, no Vercel runtime).

---

## Architecture Overview

- **Hosting & APIs:** Cloudflare Workers (`worker/index.ts`) using pure Fetch API & Web Crypto API (`nodejs_compat` enabled in `wrangler.jsonc`).
- **Database, Auth & Private Files:** Supabase PostgreSQL (`supabase/migrations/0001_initial_schema.sql`), Supabase Auth, and private Storage bucket `paid-pdfs` (`0002_rls_and_storage.sql`).
- **Payments:** Razorpay Orders API + raw-body HMAC-SHA256 webhook verification (`https://store.netoday.in/api/webhooks/razorpay`) + idempotent atomic PostgreSQL transaction (`confirm_captured_payment`).
- **AI:** Google Gemini API (`gemini-helium`) via server-side Fetch (`store: false`).
- **Automation:** Cloudflare Cron Triggers (`0 18 * * *`, `*/30 * * * *`, `0 * * * *`) running small, resumable free-tier-safe batches.
- **Large PDFs:** Streamed directly between browser and Supabase private storage via short-lived signed URLs (upload & download), never buffered through Cloudflare Worker memory.

---

## Complete 14-Step Deployment Instructions

### 1. Export the Google AI Studio Project
Download the project archive (or use the GitHub sync button in AI Studio) and verify these key files are present:
`wrangler.jsonc`, `worker/index.ts`, `supabase/migrations/`, `supabase/seed.sql`, `scripts/init-supabase.mjs`, `.dev.vars.example`, and `package.json`.

### 2. Upload Source Code to GitHub
```bash
git init
git add .
git commit -m "Initial NEToday Digital Store — Cloudflare Workers + Supabase"
git branch -M main
git remote add origin https://github.com/YOUR_ORG/netoday-digital-store.git
git push -u origin main
```
Ensure `.gitignore` excludes `.env`, `.dev.vars`, and `.wrangler/` (already configured).

### 3. Create the Supabase Database
1. Sign in to [supabase.com](https://supabase.com) and create a new free-tier project (select the closest region, e.g., **Mumbai `ap-south-1`**).
2. Save your **Project URL**, **Publishable (anon) Key**, and **Service Role Key** from **Project Settings → API**.

### 4. Apply SQL Migrations and RLS Policies
In **Supabase Dashboard → SQL Editor**, execute in exact order:
1. `supabase/migrations/0001_initial_schema.sql` (schema, indexes, integer paise checks, atomic RPCs)
2. `supabase/migrations/0002_rls_and_storage.sql` (Row-Level Security on every table + private storage policies)
3. `supabase/seed.sql` (20 categories, 7 demo/free products, coupons, email templates, automation jobs)

Verify via terminal:
```bash
SUPABASE_URL="https://YOUR_PROJECT.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY" \
npm run db:init
```

### 5. Configure Private Storage
Confirm in **Supabase → Storage**:
- `paid-pdfs` exists with **Public = OFF** (50 MB PDF limit).
- `sample-previews` exists with **Public = ON** (previews & cover assets only).
Admins upload paid PDFs directly to Supabase using signed upload URLs from `POST /api/storage/upload-url`.

### 6. Create a Cloudflare Worker
1. Sign in to [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → **Create Worker**.
2. Choose **Import a repository** from GitHub (recommended for automatic deployments) or run `npx wrangler login` locally.

### 7. Connect the GitHub Repository
Select your `netoday-digital-store` GitHub repo and `main` branch.

### 8. Configure Build and Deployment Commands
- **Build command:** `npm run build`
- **Deploy command:** `npx wrangler deploy`
- **Output directory:** `dist` (configured automatically in `wrangler.jsonc`)

### 9. Add Environment Variables and Secrets
Never place secrets inside `wrangler.jsonc` or frontend `VITE_` variables. Set each secret via Cloudflare Dashboard (**Worker → Settings → Variables and Secrets**) or CLI:
```bash
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_PUBLISHABLE_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put RAZORPAY_KEY_ID
npx wrangler secret put RAZORPAY_KEY_SECRET
npx wrangler secret put RAZORPAY_WEBHOOK_SECRET
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put EMAIL_PROVIDER_API_KEY
npx wrangler secret put CRON_SECRET
```
Start with `STORE_MODE="demo"` and `RAZORPAY_MODE="test"` in `wrangler.jsonc`.

### 10. Connect Custom Domain `store.netoday.in`
In **Cloudflare Dashboard → Workers → `netoday-digital-store` → Settings → Domains & Routes**:
Add Custom Domain `store.netoday.in` (Cloudflare provisions TLS/SSL automatically when `netoday.in` DNS is managed on Cloudflare).

### 11. Configure Razorpay Webhooks
In **Razorpay Dashboard → Settings → Webhooks → Add New Webhook**:
- **URL:** `https://store.netoday.in/api/webhooks/razorpay`
- **Secret:** Match `RAZORPAY_WEBHOOK_SECRET`
- **Active Events:** `payment.captured`, `payment.failed`, `refund.processed`

### 12. Test Payments and Secure Downloads
1. Set `RAZORPAY_MODE="test"` and test UPI/Card payments with Razorpay test credentials.
2. Verify `GET /api/health` returns `"supabaseReachable": true`.
3. Verify `GET /api/integrations/status` shows **0 errors** (no secrets returned).
4. Confirm captured webhook triggers `confirm_captured_payment` atomically and creates one row in `entitlements`.
5. Confirm `POST /api/downloads/request-token` denies unauthenticated/refunded callers and returns a short-lived signed Supabase Storage URL for valid owners.

### 13. Create the First Super Admin
1. Register `bishudeb@netoday.in` in Supabase Authentication (and verify email).
2. Run once in **Supabase SQL Editor**:
```sql
insert into public.user_roles (user_id, role)
select id, 'super_admin'::public.app_role
from auth.users
where email = 'bishudeb@netoday.in'
on conflict (user_id) do update set role = 'super_admin';
```

### 14. Enable Production Mode After Successful Testing
1. Review legal policies (`Privacy`, `Terms`, `Refund`, `Delivery`, `Copyright`, `Grievance`) and replace demo products with editor-verified PDFs uploaded to `paid-pdfs`.
2. Switch Razorpay keys to **Live Mode**, set `RAZORPAY_MODE="live"` and `STORE_MODE="live"`, and redeploy via `npm run cf:deploy`.
3. Verify **Admin → Integrations & Cost** confirms **Live** mode with zero pending warnings.

---

## Local Testing Commands
```bash
npm run dev          # Local AI Studio / Express preview server on :3000
npm run cf:dev       # Local Cloudflare Worker runtime via Wrangler (uses .dev.vars)
npm run lint         # TypeScript verification
npm run build        # Production Vite bundle -> ./dist
npm run cf:deploy    # Build & deploy to Cloudflare Workers
npm run cf:tail      # Live Worker log stream
```
