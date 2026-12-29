# LemonBoard

Private work board for Websites, Marketing, and internal SEO. Built with React, Hono, and SQLite / Cloudflare D1 (plus a standalone PHP 8.2+ & MySQL release for cPanel hosting).

**Live cPanel deployment:** `https://ranklemon.lemonhost.com.au`

## Features

- 3-column Kanban board (**Pending**, **In Progress**, **Done**) with filtering by view, work area, project, and assignee
- Project directory (active and archived projects) with area grouping (`Websites`, `Marketing`, `Internal`)
- Staff management with role-based access (`admin` / `member`), one-time activation codes, and safe offboarding triage
- Optimistic concurrency control with conflict alerts and full task history audit trail
- Multiple deployment targets: cPanel (PHP + MySQL), Node.js + SQLite, or Cloudflare Workers + D1

## Local development

Requires **Node.js 24+**.

```bash
npm ci
npm run dev
```

Open `http://localhost:5173`. No Google account or `.env` setup is required. The one-time administrator setup code is written to `data/local-password/First setup.txt` (or beside `SQLITE_DB_PATH` if set) and is removed automatically after enrollment.

To use an existing Google Workspace OAuth setup instead, set `AUTH_MODE=google` explicitly.

## cPanel hosting (PHP 8.2+ & MySQL 8)

Run `npm run build:cpanel` to generate the deployable package in `dist-cpanel/`. See [cpanel/INSTALL.md](cpanel/INSTALL.md) for the full installation checklist.

- **Database:** Create a MySQL database & user (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) and import `cpanel/schema.sql` once in phpMyAdmin.
- **PHP version:** Ensure the subdomain uses **PHP 8.2 or 8.3** with `pdo_mysql` and `mbstring` enabled.
- **Private config:** Store `config.php` and the PHP backend files (`app.php`, `auth.php`, `directory.php`, `tasks.php`) protected from direct HTTP access (outside the document root, or inside a private folder denied by `.htaccess` — verify `config.php` returns `403 Forbidden`).
- **Permissions:** Use `0755` for directories and `0644` for files.
- **Updating an existing live site:** Upload only `index.html` and `assets/` from `dist-cpanel/public/` to preserve `config.php`, `.htaccess` PHP handlers, the MySQL database, and active member sessions.

## One-upload cPanel preview (SQLite)

Run `npm run build:preview` to build a self-contained SQLite preview package under `dist-preview-*/upload/` (keep `First admin code.txt` private on your machine). Requires HTTPS, Apache rewrite support, PHP 8.2+ with `mbstring` and `pdo_sqlite`, and write access to the cPanel home folder. Check `/api/health` if anything fails.

## Node.js hosting build

Run `npm run build:host` to generate the deployable Node.js + SQLite app in `dist/`. Follow [hosting/HOSTING.md](hosting/HOSTING.md) and [docs/PASSWORDS.md](docs/PASSWORDS.md). Never expose the release directory as a public static site.

## Checks & operations

```bash
npm run lint        # ESLint (zero warnings)
npm test            # Vitest integration tests
npm run build       # Production Vite client build
npm run test:e2e    # Playwright E2E tests (run `npx playwright install chromium` first)
```

Backup and monitoring helpers: `npm run ops:backup`, `npm run ops:recover`, `npm run ops:monitor`, `npm run db:backup`, `npm run db:restore`, and `npm run db:verify`.

## Repository workflow

Commit changes to `master`, open a PR into `main`, and merge after CI passes.
