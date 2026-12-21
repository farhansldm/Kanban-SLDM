/**
 * SLDM Kanban — Hono Application Factory (Pure JavaScript)
 *
 * Runtime-agnostic HTTP application shared identically by:
 * 1. Cloudflare Workers + D1 (`src/server/worker.js`)
 * 2. Node.js + SQLite on existing SLDM hosting (`src/server/node-server.js`)
 * 3. Automated Integration Test Suite (`tests/integration/*.test.js`)
 */

import { minuteLimit } from './middleware/traffic.js';
import { Hono } from 'hono';
import { compress } from 'hono/compress';
import { bodyLimit } from 'hono/body-limit';
import { AppError, ERROR_CODES } from '../shared/errors.js';
import { mapDatabaseError } from './db/client.js';
import { resolveServerEnv } from './env.js';
import { resolveSessionMiddleware } from './middleware/auth.middleware.js';
import { csrfProtectionMiddleware } from './middleware/csrf.middleware.js';
import { securityHeadersMiddleware } from './middleware/security.middleware.js';
import { authRoutes } from './routes/auth.routes.js';
import { meRoutes } from './routes/me.routes.js';
import { peopleRoutes } from './routes/people.routes.js';
import { projectsRoutes } from './routes/projects.routes.js';
import { tasksRoutes } from './routes/tasks.routes.js';

/**
 * Creates a configured Hono application instance.
 * @param {{
 *   resolveDb: (c: import('hono').Context) => object,
 *   resolveRawEnv?: (c: import('hono').Context) => Record<string, any>
 * }} adapters
 */
export function createKanbanApp(adapters) {
  const app = new Hono();

  // 1. Inject DB binding & validated server environment into request context
  app.use('*', async (c, next) => {
    const rawEnv = adapters.resolveRawEnv ? adapters.resolveRawEnv(c) : (c.env || {});
    const reqOrigin = new URL(c.req.url).origin;
    const appEnv = resolveServerEnv(rawEnv, reqOrigin);
    const db = adapters.resolveDb(c);

    c.set('peer', adapters.peer?.(c) || 'local');
    c.set('db', db);
    c.set('appEnv', appEnv);
    c.set('newCode', adapters.newCode);
    await next();
  });

  // 2. Global HTTP security headers
  app.use('*', securityHeadersMiddleware);
  if (adapters.compressResponses) {
    const compressResponse = compress();
    app.use('*', (c, next) => {
      const path = c.req.path;
      if (path.startsWith('/auth/') || path === '/api/me') return next();
      return compressResponse(c, next);
    });
  }

  app.use('*', bodyLimit({
    maxSize: 128 * 1024,
    onError: (c) => c.json({ error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Request too large.' } }, 413),
  }));

  // 3. Lightweight health check for hosting probes & deployment verification
  app.get('/api/health', async (c) => {
    const db = c.get('db');
    const appEnv = c.get('appEnv');
    const probe = await db.prepare('SELECT EXISTS(SELECT id FROM tasks LIMIT 1) AS populated, 1 AS ok').first();
    return c.json({
      status: probe && Number(probe.ok) === 1 ? 'ok' : 'degraded',
      service: 'sldm-kanban',
      environment: appEnv.environment,
      timestamp: new Date().toISOString(),
    });
  });

  // 4. Session resolution + CSRF defense on /auth/* and /api/*
  const loginLimit = minuteLimit(60, c => c.get('peer'));
  app.use('/auth/google/login', loginLimit);
  app.use('/auth/callback', minuteLimit(90, c => c.get('peer')));
  app.use('/api/*', minuteLimit(3000, c => c.get('peer')));
  app.use('/auth/*', resolveSessionMiddleware, csrfProtectionMiddleware);
  app.use('/api/*', resolveSessionMiddleware, csrfProtectionMiddleware);

  app.use('/api/*', minuteLimit(360, c => c.get('person')?.id || c.get('peer')));

  // 5. Mount domain route groups matching Blueprint Section 5
  adapters.registerPasswords?.(app);
  app.route('/auth', authRoutes);
  app.route('/api/me', meRoutes);
  app.route('/api/people', peopleRoutes);
  app.route('/api/projects', projectsRoutes);
  app.route('/api/tasks', tasksRoutes);

  // 6. Clean JSON 404 for unknown /api or /auth paths
  app.all('/auth/*', (c) => c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Unknown sign-in route.' } }, 404));
  app.all('/api/*', (c) =>
    c.json(
      {
        error: {
          code: ERROR_CODES.NOT_FOUND,
          message: `API endpoint ${c.req.method} ${new URL(c.req.url).pathname} was not found.`,
        },
      },
      404
    )
  );

  // 7. Centralized JSON Error Boundary
  app.onError((err, c) => {
    const mapped = err instanceof AppError ? err : mapDatabaseError(err);
    if (mapped.httpStatus >= 500) {
      console.error('[SLDM Kanban Server Error]', c.req.method, mapped.code);
    }
    return c.json(mapped.toJSON(), mapped.httpStatus);
  });

  return app;
}
