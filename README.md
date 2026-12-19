# SLDM Kanban

One private board for Websites, Marketing and internal SEO. React, Hono, SQLite or Cloudflare D1.

Start with the [SLDM launch checklist](docs/LAUNCH.md) for setup, test results and rollout decisions.

## Hosting build

Run `npm run build:host` to generate the deployable Node.js and SQLite app in `dist`. Follow the [hosting instructions](hosting/HOSTING.md). Never expose the release directory as a public static site.

## Sign in without Google

For Node and SQLite, use the [email and password guide](docs/PASSWORDS.md). A private setup key creates the first administrator. Administrators share one-time activation codes directly with staff.

## Local setup with Google

Use Node.js 24 and run `npm ci`. Copy `.env.example` to `.env`. Configure the Google OAuth client, its exact callback URL and the first admin’s verified work email in `BOOTSTRAP_ADMIN_EMAIL`. Set the allowed Workspace domain for domain-restricted access.

Run `npm run dev` and open http://localhost:5173. Migrations run automatically. The configured admin claims a pending invitation through Google on first sign-in. An unconfigured workspace has no people, projects or tasks.

## Checks and releases

Run `npm run lint`, `npm test`, `npm run build` and `npm run test:e2e`. Install Chromium with `npx playwright install chromium` first. Browser tests use a dedicated loopback server and in-memory database.

Commit phases to master, open a PR into main, and merge after CI passes. See [deployment and recovery](docs/ADMIN_DEPLOY_AND_RECOVERY.md), [staff guide](docs/STAFF_ONBOARDING.md) and [pilot checks](docs/PILOT_ACCEPTANCE_CHECKLIST.md).
