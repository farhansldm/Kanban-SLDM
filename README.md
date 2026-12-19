# SLDM Kanban

One private board for Websites, Marketing and internal SEO. React, Hono, SQLite or Cloudflare D1.

Start with the [SLDM launch checklist](docs/LAUNCH.md) for setup, test results and rollout decisions.

## One-upload cPanel test

Run `npm run build:preview`. Zip only the contents of the new `dist-preview-*/upload` folder, including `.htaccess`. Keep `First admin code.txt` on your computer. This build targets `https://kanban.paintingbydesignsydney.com.au`. Extract the ZIP into the empty subdomain document root, then open the site and enter the private code once to create the administrator. Use test data only.

Requires HTTPS, Apache rewrite support, PHP 8.2+ with mbstring and PDO SQLite, and write access to the cPanel home folder under `/home/USER` or `/homeN/USER`. The shared test database is created in `~/.sldm-kanban-preview/board.sqlite`. Removing or replacing website files does not erase that database. A new build code cannot take over an existing workspace. For errors, check `/api/health` first.

## cPanel hosting

Run `npm run build:cpanel` for the standalone PHP and MySQL release in `dist-cpanel`. Read [the installation guide](cpanel/INSTALL.md) first. Only the contents of `public` belong in the subdomain document root. This release has its own empty database.

## Node hosting build

Run `npm run build:host` to generate the deployable Node.js and SQLite app in `dist`. Follow the [hosting instructions](hosting/HOSTING.md). Never expose the release directory as a public static site.

## Sign in without Google

For Node and SQLite, use the [email and password guide](docs/PASSWORDS.md). A private setup key creates the first administrator. Administrators share one-time activation codes directly with staff.

## Local development

Use Node.js 24, run `npm ci` and `npm run dev`, then visit http://localhost:5173.
No Google account or configuration file is required. Find the private administrator code
in `data/local-password/First setup.txt` next to the database. If you set `SQLITE_DB_PATH`,
look in that file’s directory instead. The code file disappears after enrollment.
For a separate existing Google installation, select `AUTH_MODE=google` explicitly.

## Checks and releases

Run `npm run lint`, `npm test`, `npm run build` and `npm run test:e2e`. Install Chromium with `npx playwright install chromium` first. Browser tests use a dedicated loopback server and in-memory database.

Commit phases to master, open a PR into main, and merge after CI passes. See [deployment and recovery](docs/ADMIN_DEPLOY_AND_RECOVERY.md), [staff guide](docs/STAFF_ONBOARDING.md) and [pilot checks](docs/PILOT_ACCEPTANCE_CHECKLIST.md).
