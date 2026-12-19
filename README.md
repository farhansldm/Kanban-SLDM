# SLDM Kanban

One private board for Websites, Marketing and internal SEO. React, Hono, SQLite or Cloudflare D1.

Start with the [SLDM launch checklist](docs/LAUNCH.md) for setup, test results and rollout decisions.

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
