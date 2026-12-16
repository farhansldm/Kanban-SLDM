# Performance and release checks

## What ships

- A successful cookie-free GET to `/auth/config` can stay in the browser's private cache for 60 seconds. Session and board data use `no-store`. Do not enable shared response caching for staff, tasks, projects or OAuth callbacks.
- The Node server loads the built client into memory at startup. Restart after each build. Versioned assets under `/assets/` have a one-year immutable policy. HTML revalidates. Node negotiates compression for large responses and excludes sign-in and session identity responses.
- SQLite reuses a WAL connection and up to 128 compiled statements per connection. Read-only batches use a deferred transaction. Board reads batch page queries and group counts by status. Project labels load together using a single JSON parameter. No per-card database calls are needed. User-specific results are never memoized.
- Board columns use independent cursors. Load more requests one column, and changing filters cancels stale work. Search waits 250 ms for typing to stop. Only one responsive board layout mounts. The board, directories and task forms load on demand. Vite minifies production assets and the browser defers module scripts. Loading skeletons cover board and route loads.
- The current board uses small SVG icons and system fonts. No raster photo pipeline or external font downloads are needed. Keep the small critical stylesheet in the head to prevent a flash of unstyled content.
- People and Projects show 20 results per page. Both directories still load in full for selectors. If they grow, measure the list endpoints, introduce cursor-based search for selectors and retain selected IDs outside the current page. Check the query plan for text searches on large workspaces. Substring searches can still scan rows.

## Hosting choices

Start with one Node process on persistent local storage, or use Workers with a real D1 binding. Request limits apply per process or Worker isolate. Limits per minute are 60 login starts and 90 callbacks per peer, 3,000 API calls per peer and 360 per account or unsigned peer. A reverse proxy may group staff under one peer. Configure edge limits with the host as needed. A SQL connection pool does not suit this SQLite setup. D1 manages connections. Never balance traffic between independent copies of the SQLite file.

For a CDN, point the existing HTTPS hostname at the hosting provider, enable compression and cache only hashed static assets publicly. Bypass `/auth/*` and `/api/*`. Verify a repeat asset request is a cache hit, HTML revalidates and authenticated responses are never served from a shared cache. Workers static assets are configured in `wrangler.toml`. Replace the target database ID, apply migrations and configure secrets before deploying.

If measured traffic requires multiple origins, move every origin to the same managed database and session store first. Probe a readiness route that checks database access, remove unhealthy origins and drain old connections before rollout. Test a write on one instance followed by a read and sign-out on another. No external CDN or load balancer is provisioned by this repository.

## Verification

Run `npm ci`, `npm run lint`, `npm audit`, `npm test` and `npm run test:e2e` on Node 24. The browser suite builds production assets and uses an isolated in-memory database. Run `npx wrangler deploy --dry-run --env staging` to validate packaging without deployment.

For lab measurements, start `node tests/helpers/browser-server.js` after the build, open `http://127.0.0.1:18787` and sign in using a test fixture. Run Lighthouse navigation audits on mobile and desktop while preserving sign-in. Confirm `/api/tasks` was requested. Stop the local server afterwards. Never publish reports containing session cookies or staff data.

Before rollout, test Google login with an invited account and rejection of an uninvited account on staging. Measure API p50 and p95 under representative board sizes and concurrent edits. Check field LCP, INP and CLS at the 75th percentile separately from lab scores. Compare with the previous release before expanding traffic.
