# SLDM Kanban launch checklist

Local checks have passed. Live authentication, hosting, backup scheduling and team acceptance need SLDM access. Merging to GitHub does not deploy the app.

## 1. Confirm the launch decisions

| Owner | Decision |
| --- | --- |
| SLDM owner | Confirm production and staging hostnames and the work email domain. The sample `sldm.co` values are proposals. |
| Hosting owner | Confirm the provider and plan. Use one Node 24 instance with persistent SQLite storage if supported. Otherwise use the Workers and D1 path. |
| Workspace administrator | Identify the first administrator and a backup by work email. Keep credentials and backup keys in the host secret manager. |
| Project leads | Confirm shared visibility. All members can see all projects. Exclude confidential clients until project-level permissions exist. |

## 2. Set up staging

For the self-managed Node password board, follow [password setup](PASSWORDS.md) in place of Google configuration and Google-specific tests below. Check first admin creation, invitation activation, code expiry, reset, sign-out and deactivation on staging.

1. Follow the [deployment guide](ADMIN_DEPLOY_AND_RECOVERY.md) for the chosen host. Use a separate database, HTTPS origin and secrets. Register the exact Google callback for each environment.
2. For Node, build the approved commit using `npm ci` and `npm run build`. Use loopback behind a local reverse proxy. Set `HOST=0.0.0.0` only if required inside a network-isolated hosting container. Set the absolute volume path, HTTPS origin, Google credentials, allowed domain and admin email. Run `npm run preflight`, then `npm run db:migrate` and `npm start`. Restart after each build.
3. For Workers, set the D1 binding and secrets for each environment. Apply staging migrations and deploy staging first. Connect the custom hostname in the provider account.
4. Verify `/api/health` reports the intended environment and `/api/me` rejects unsigned requests. Check HTTPS, real login, logout and restart persistence. Test invited, uninvited and deactivated Google accounts. Invitations activate on first matching login. Share the login link manually.
5. Promote a second active administrator. Confirm independent sign-in for both administrators. Set up backup jobs and alerts using the deployment guide. Record a successful independent recovery drill.

## 3. Run the pilot

Use the [five-day pilot](PILOT_ACCEPTANCE_CHECKLIST.md) and [staff guide](STAFF_ONBOARDING.md) with one lead each from Websites, Marketing and internal SEO. Keep sample work in staging. Test a physical phone. Record an owner and retest date for every issue. Agree which board holds real work during the pilot.

## 4. Release or roll back

- Develop on `master`, open a PR to `main`, check CI, merge and confirm the main run. Record the commit SHA. Release the tested commit through the chosen host. Keep the previous build available.
- Before upgrades, take a verified backup. Reconcile existing same-area project names differing only by case or outer spaces before importing legacy data. Use a fresh production database for first launch.
- Confirm both admins, invitations, one real project per work area, assignment, completion, logout and a fresh backup. Test alert delivery. Record approval, SHA and backup location privately.
- For a failed release, pause writes and switch to the previous compatible build. For incompatible schema changes follow the recovery guide using a new database path. Preserve the original database.

## Local verification

The in-memory scale harness uses one warm-up and 20 timed requests per endpoint. Results exclude external network latency and rendering. Rerun `npm run test:scale` to compare releases.

| Staff | Projects | Tasks | Board p95 | Search p95 | Projects p95 | People p95 |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 20 | 500 | 12.9 ms | 8.1 ms | 3.2 ms | 3.2 ms |
| 30 | 100 | 5,000 | 19.3 ms | 35.1 ms | 8.1 ms | 17.3 ms |
| 100 | 500 | 25,000 | 75.4 ms | 169.9 ms | 35.8 ms | 94.2 ms |

At every size, eight edits to one card version produced one save and seven conflicts. Browser tests cover desktop and emulated mobile Chromium. Production capacity and real-user Web Vitals remain unmeasured.
