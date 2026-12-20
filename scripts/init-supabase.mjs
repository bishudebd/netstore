/**
 * NEToday Digital Store — Supabase Initialization & Verification Script
 * Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run db:init
 *
 * Verifies required credentials, checks schema tables via PostgREST,
 * ensures private storage bucket `paid-pdfs` exists, and prints a clean
 * readiness checklist without ever logging secret values.
 */

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.');
  console.error('Set them in your shell or export from .dev.vars before running npm run db:init.');
  process.exit(1);
}

const headers = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
};

async function checkTable(table) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*&limit=1`, { headers });
  if (!res.ok) {
    console.log(`  [MISSING] table public.${table} (HTTP ${res.status})`);
    return false;
  }
  const rows = await res.json();
  console.log(`  [OK]      table public.${table} (${rows.length > 0 ? 'has rows' : 'ready/empty'})`);
  return true;
}

async function ensureBucket(id, isPublic) {
  const listRes = await fetch(`${SUPABASE_URL}/storage/v1/bucket/${id}`, { headers });
  if (listRes.ok) {
    const info = await listRes.json();
    console.log(`  [OK]      storage bucket "${id}" (public=${Boolean(info.public)})`);
    return true;
  }
  const createRes = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      id,
      name: id,
      public: isPublic,
      file_size_limit: isPublic ? 15728640 : 52428800,
      allowed_mime_types: isPublic
        ? ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
        : ['application/pdf'],
    }),
  });
  if (createRes.ok) {
    console.log(`  [CREATED] storage bucket "${id}" (public=${isPublic})`);
    return true;
  }
  console.log(`  [WARN]    could not verify/create bucket "${id}" (HTTP ${createRes.status})`);
  return false;
}

async function main() {
  console.log('Checking Supabase readiness for NEToday Digital Store...');
  const tables = [
    'profiles',
    'user_roles',
    'categories',
    'products',
    'digital_files',
    'orders',
    'order_items',
    'payments',
    'payment_events',
    'entitlements',
    'download_logs',
    'coupons',
    'email_logs',
    'automation_jobs',
    'public_settings',
    'website_settings',
  ];

  let okCount = 0;
  for (const t of tables) {
    if (await checkTable(t)) okCount++;
  }

  await ensureBucket('paid-pdfs', false);
  await ensureBucket('sample-previews', true);

  console.log(`\nSchema check: ${okCount}/${tables.length} tables reachable.`);
  if (okCount < tables.length) {
    console.log('Next step: Run supabase/migrations/0001_initial_schema.sql, 0002_rls_and_storage.sql, and supabase/seed.sql in the Supabase SQL Editor.');
    process.exit(1);
  }
  console.log('Supabase is ready for Cloudflare Workers production deployment.');
}

main().catch((err) => {
  console.error('Initialization check failed:', err.message);
  process.exit(1);
});
