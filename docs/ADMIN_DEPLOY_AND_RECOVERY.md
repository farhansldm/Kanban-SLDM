# SLDM Kanban — Admin Deployment, Operations & Disaster Recovery Guide

This runbook enables SLDM's **Hosting Owner** and **Backup Admin** to configure authentication, deploy updates, run SQL migrations, and rehearse database backup & recovery without relying on the original developer.

---

## 1. Google Workspace OpenID Connect (OIDC) Setup

1. Open the [Google Cloud Console](https://console.cloud.google.com/) under an SLDM-owned project.
2. Navigate to **APIs & Services → OAuth consent screen**:
   * Select **Internal** (restricts sign-in at Google's level to SLDM Google Workspace users).
   * App name: `SLDM Kanban`, scopes: `openid`, `email`, `profile`.
3. Navigate to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   * Application type: **Web application**
   * Authorized JavaScript origins:
     * Staging: `https://kanban-staging.sldm.co`
     * Production: `https://kanban.sldm.co`
   * Authorized redirect URIs:
     * Staging: `https://kanban-staging.sldm.co/auth/callback`
     * Production: `https://kanban.sldm.co/auth/callback`
4. Record the **Client ID** (`GOOGLE_CLIENT_ID`) and **Client Secret** (`GOOGLE_CLIENT_SECRET`), and set `GOOGLE_ALLOWED_HD=sldm.co`.

---

## 2. Hosting Path A: Existing SLDM Hosting (Node.js 24 & SQLite)

Choose this path if SLDM's existing server supports Node.js 24, persistent disk storage, and an HTTPS reverse proxy (Nginx / Caddy / Apache) for `kanban.sldm.co`.

### Initial Provisioning & Deploy
```bash
git clone https://github.com/farhansldm/Kanban-SLDM.git /srv/sldm-kanban
cd /srv/sldm-kanban
npm ci
cp .env.example .env
```

Set the first admin’s verified email and name in `/srv/sldm-kanban/.env` before sign-in. Replace the sample domains with the deployed origins.
```ini
ENVIRONMENT=production
PORT=8787
APP_ORIGIN=https://kanban.sldm.co
SQLITE_DB_PATH=/var/lib/sldm-kanban/sldm-kanban.db
SESSION_TTL_HOURS=168
GOOGLE_CLIENT_ID=<your-client-id>
GOOGLE_CLIENT_SECRET=<your-client-secret>
GOOGLE_REDIRECT_URI=https://kanban.sldm.co/auth/callback
GOOGLE_ALLOWED_HD=sldm.co
ENABLE_DEV_AUTH=false
BOOTSTRAP_ADMIN_EMAIL=
BOOTSTRAP_ADMIN_NAME=
```

Build, migrate, and launch:
```bash
npm run db:migrate
npm run build
npm start
```

Verify health probe:
```bash
curl -sS https://kanban.sldm.co/api/health
# Expect: {"status":"ok","service":"sldm-kanban","environment":"production",...}
```

> **Isolation Rule:** Always use a separate `SQLITE_DB_PATH` (for example `/var/lib/sldm-kanban/staging.db`) and separate `.env` for staging.

---

## 3. Hosting Path B: Cloudflare Workers + D1 (Low-Cost Managed Fallback)

### 1. Create isolated Staging and Production D1 Databases
```bash
npx wrangler d1 create sldm-kanban-staging
npx wrangler d1 create sldm-kanban-prod
```
Paste each returned `database_id` into `wrangler.toml` under `[[env.staging.d1_databases]]` and `[[env.production.d1_databases]]`.

### 2. Configure Worker Secrets (Never commit secrets to `wrangler.toml`)
```bash
# Staging secrets
npx wrangler secret put GOOGLE_CLIENT_ID --env staging
npx wrangler secret put GOOGLE_CLIENT_SECRET --env staging
npx wrangler secret put BOOTSTRAP_ADMIN_EMAIL --env staging

# Production secrets
npx wrangler secret put GOOGLE_CLIENT_ID --env production
npx wrangler secret put GOOGLE_CLIENT_SECRET --env production
npx wrangler secret put BOOTSTRAP_ADMIN_EMAIL --env production
```

### 3. Apply Versioned SQL Migrations & Deploy
```bash
# Deploy to Staging first
npm run db:migrate:d1:staging
npm run cf:deploy:staging

# Verify staging, then deploy to Production
npm run db:migrate:d1:prod
npm run cf:deploy:prod
```

---

## 4. Routine Admin Operations

* **Adding Staff:** Open **People → Add Staff Member**, enter their `@sldm.co` email and role (`Member` or `Admin`), and send them `https://kanban.sldm.co/login`.
* **Offboarding Departing Staff:** Open **People → Deactivate** next to their name.
  * Any active browser sessions are revoked immediately.
  * If they own open `Pending` or `In Progress` tasks, the Guided Offboarding dialog will prompt you to either **bulk-reassign** those open cards to an active lead or **return them to Pending (Unassigned)**.
  * Completed (`Done`) cards keep their name with an `Inactive` badge for audit accuracy.
* **Backup Admin Rule:** Keep **at least two active Admins** provisioned in production so one Admin is always available during PTO or account lockouts. (The database also enforces a hard floor of at least one active Admin at all times.)

---

## 5. Backup, Staging Restore Drill & Disaster Recovery

### A. Before Any Schema Migration or Major Release
Always export a verified snapshot before applying new SQL migrations:

* **On Node.js Hosting:**
  ```bash
  npm run db:backup -- --out ./backups/pre-release-$(date +%F).json
  ```
* **On Cloudflare D1:**
  ```bash
  npx wrangler d1 export sldm-kanban-prod --env production --remote --output=./backups/d1-prod-$(date +%F).sql
  ```
  Store backup files in an encrypted, access-restricted SLDM storage bucket (never in public repos or shared client folders).

### B. Rehearsing a Staging Restore & Verification Drill
Blueprint Section 6 & 7 require proving recovery into an isolated staging database:

```bash
# 1. Export snapshot from source database
node scripts/backup-export.js --db ./data/sldm-kanban.db --out ./backups/drill.json

# 2. Atomically restore into isolated staging database
node scripts/backup-restore.js --in ./backups/drill.json --db ./data/staging-restore.db

# 3. Run structural, foreign-key, trigger & SHA-256 checksum reconciliation
node scripts/backup-verify.js --db ./data/staging-restore.db --snapshot ./backups/drill.json
```
Expected output:
```text
[db:verify] PASSED all integrity checks on ./data/staging-restore.db
```

### C. Cloudflare D1 Point-in-Time Recovery (Time Travel)
Cloudflare D1 maintains automatic Time Travel history (**7 days** on Free, **30 days** on Workers Paid):

1. Check the bookmark immediately prior to an accidental change:
   ```bash
   npx wrangler d1 time-travel info sldm-kanban-prod --timestamp="2026-12-10T09:00:00Z" --env production
   ```
2. Record the current recovery point and expected data-loss window in SLDM's ops log.
3. Restore to the verified timestamp:
   ```bash
   npx wrangler d1 time-travel restore sldm-kanban-prod --timestamp="2026-12-10T09:00:00Z" --env production
   ```
