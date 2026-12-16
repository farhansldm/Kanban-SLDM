/**
 * SLDM Kanban — Cloudflare Workers + D1 Production Entrypoint
 *
 * Serves both the `/auth` + `/api` Hono application (bound to `env.DB` D1)
 * and the compiled React.js SPA (`env.ASSETS`) on the exact same HTTPS origin.
 */

import { createKanbanApp } from './app.js';

const apiApp = createKanbanApp({
  peer: c => c.req.header('CF-Connecting-IP'),
  resolveDb: (c) => {
    if (!c.env || !c.env.DB) {
      throw new Error('Cloudflare D1 binding "DB" is missing from wrangler.toml / Worker env.');
    }
    return c.env.DB;
  },
  resolveRawEnv: (c) => c.env || {},
});

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) {
      return apiApp.fetch(request, env, ctx);
    }

    // Serve compiled Vite React.js assets & SPA index.html fallback via Cloudflare Assets binding
    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }

    return apiApp.fetch(request, env, ctx);
  },
};
