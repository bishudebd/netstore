# NETDigital Backup, Security & Disaster Recovery Runbook

Production: `https://shop.netoday.in/` | Worker: `netstore` | Repo: `bishudebd/netstore` (`main`)

## 1. Distinction Between Recovery Layers
- **Application Code Rollback**: Reverts Worker/frontend code only (`npx wrangler rollback` or revert commit on `main`). Does **NOT** revert database records or R2 files.
- **Database Recovery**: Restores PostgreSQL (Supabase) or D1 records independently from code.
- **Private File Recovery**: Restores paid PDFs, sample PDFs, cover images, website media, and support attachments independently from the database.

## 2. Database Backup Strategy
### Production (Supabase PostgreSQL)
- **Automated Provider Backups**: Supabase Free tier does **not** include automated point-in-time recovery (PITR). For production daily automated backups, enable Supabase Pro or run an off-platform scheduled export (`pg_dump`) into encrypted cold storage outside this GitHub repository.
- **Manual Export Command (run securely on operator machine, never commit output to GitHub)**:
  ```bash
  pg_dump --format=custom --no-owner --file=netdigital-db-$(date +%Y%m%d).dump "$SUPABASE_DB_URL"
  sha256sum netdigital-db-*.dump > netdigital-db-checksum.sha256
  ```
- **If Migrating to Cloudflare D1**: Use `wrangler d1 time-travel info <DB>` and `wrangler d1 export <DB> --remote --output=backup.sql` (D1 export cannot run inside the Worker runtime).

### Local / Preview Verification Snapshots
- Triggered from **Admin -> Security & Recovery -> Create Encrypted Backup Snapshot**.
- Stored strictly inside `private_uploads/backups/` (gitignored, AES-256-GCM encrypted when `ADMIN_2FA_ENCRYPTION_KEY` is configured, SHA-256 integrity verified). Never exposed over HTTP.

## 3. Private File & Media Backup Strategy
Database recovery does **not** automatically restore R2 or Supabase Storage objects.
1. Generate a **File Integrity Manifest** inside the Security & Recovery Centre (records file IDs, relative paths, sizes, timestamps, and SHA-256 hashes).
2. Periodically mirror private buckets (`paid-pdfs`, support attachments) to an independent storage account/provider with separate credentials so a single account compromise cannot erase both live files and backups.

## 4. Isolated Restoration Procedure (Never Overwrite Production First)
1. Spin up an **isolated staging database** or temporary schema.
2. Restore the dump:
   ```bash
   pg_restore --clean --if-exists --no-owner --dbname="$STAGING_DB_URL" netdigital-db-YYYYMMDD.dump
   ```
3. Verify checksum, table row counts (`orders`, `products`, `entitlements`, `exam_attempts`), and test login/PDF download/mock test result integrity on staging.
4. Create a **pre-restore checkpoint** of production before cutting over or selectively replaying verified rows.
5. Require **recent Super Admin reauthentication + 2FA confirmation** before authorizing any recovery action.

## 5. GitHub Deployment Protection & Secret Rotation
- Enable branch protection on `main` requiring CI (`Typecheck, Build & Worker Bundle`) to pass before merge.
- Never commit `.env`, `.dev.vars`, `private_uploads/`, PDFs, customer exports, or database dumps.
- Rotate compromised secrets via Wrangler CLI:
  ```bash
  npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
  npx wrangler secret put RAZORPAY_KEY_SECRET
  npx wrangler secret put RAZORPAY_WEBHOOK_SECRET
  npx wrangler secret put ADMIN_2FA_ENCRYPTION_KEY
  npx wrangler secret put TURNSTILE_SECRET_KEY
  npx wrangler secret put RESEND_API_KEY
  npx wrangler secret put CRON_SECRET
  ```
- Note: Changing `ADMIN_2FA_ENCRYPTION_KEY` requires re-enrolling Super Admin authenticator apps (keep recovery codes handy).

## 6. Emergency Maintenance Mode
Use **Admin -> Security & Recovery -> Emergency Maintenance Mode** during incidents:
- Storefront maintenance banner activates while keeping **Razorpay webhooks** and **Super Admin access** operational so already captured payments continue fulfilling cleanly.
- Review and resolve all alerts recorded during the incident before disabling maintenance mode.
