# SLDM Kanban — Admin Deployment, Operations & Disaster Recovery Guide

This runbook enables SLDM's **Hosting Owner** and **Backup Admin** to configure authentication, deploy updates, run SQL migrations, and rehearse database backup & recovery without relying on the original developer.

---

For self-managed Node accounts, follow [password access](PASSWORDS.md) and skip Google registration. The Google settings below apply only to the Google login option.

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
npm run build
npm run preflight
npm run db:migrate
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

## 5. Backups and recovery

### Node and SQLite

1. Create a private backup directory on a separate persistent volume. Give the backup job `SQLITE_DB_PATH`, an absolute `BACKUP_DIR` and a random 32-byte key encoded as 64 hexadecimal characters in `BACKUP_KEY_HEX`. Use a secret manager. Keep a second protected copy of the key separately. Losing it makes backups unreadable.
2. After activating the first admin, run `npm run ops:backup`. The job excludes sessions and sign-in state, encrypts with AES-256-GCM, then reads the file and restores it in memory. It publishes a timestamped `.sldm` file only after integrity, count and checksum verification. Investigate any `.pending` files.
3. Run the backup nightly and before migrations. Schedule `npm run ops:monitor` every five minutes from the app directory with `APP_ORIGIN`, `ENVIRONMENT`, `SQLITE_DB_PATH` and `BACKUP_DIR`. Alert both admins on failed or missed jobs. The monitor checks service identity, database availability, space and backup age. It fails below 10% free space or after 26 hours without a recent backup. Use independent uptime monitoring and omit cookies and query strings from proxy logs.
4. Copy encrypted backups off the host. Suggested retention is 14 daily, eight weekly and six monthly copies. Configure storage lifecycle rules after confirming the policy with SLDM. Keep old keys while their backups exist.
5. Each month rehearse recovery from the independent copy. Set the matching key and run `npm run ops:recover -- /secure/example.sldm /recovery/drill-01.db` with real paths. Then run `npm run db:verify -- --db /recovery/drill-01.db`. Recovery refuses existing paths. The resulting SQLite file contains plaintext. Protect it and remove it after review.
6. For a live incident, stop writes and preserve the original database and WAL files. Agree on the recovery point and potential data loss. Restore to a new path, verify it and start the matching release against that file. Check admin access, counts, history and a save before reopening traffic. Users sign in again.
7. The older `db:backup` and `db:restore` commands handle plaintext JSON. Restrict them to controlled migration work. Never commit snapshots.

### Workers and D1

Use separate database IDs for staging and production. The SQLite file jobs above are specific to Node. Configure provider backups, access restrictions, independent encrypted exports and alerts in the selected account. Confirm the recovery window before launch. Rehearse importing an export into an isolated database. For recovery, record the current bookmark, intended recovery point and expected data loss. Confirm source and target IDs with the backup administrator before switching traffic.
