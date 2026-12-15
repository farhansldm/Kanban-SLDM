/**
 * SLDM Kanban — Full-Stack HTTP + SQLite Integration Test Harness (Pure JS)
 *
 * Boots a fresh in-memory `NodeD1Database` with all SQL migrations & triggers
 * applied, mounts the real Hono `createKanbanApp()` stack, and provides stateful
 * session test clients that handle `sldm_session` HttpOnly cookies + CSRF headers.
 */

import { applyMigrationsToNodeDb } from '../../scripts/migrate.js';
import { seedPilotWorkspace } from './fixtures.js';
import { createKanbanApp } from '../../src/server/app.js';
import { NodeD1Database } from '../../src/server/db/node-d1-adapter.js';
import { AUTH_CONSTANTS } from '../../src/shared/constants.js';

export const TEST_ORIGIN = 'http://localhost:8787';

/**
 * Creates an isolated test workspace (fresh in-memory SQLite + Hono app).
 * @param {{ seedPilot?: boolean, envOverrides?: Record<string, string> }} [options]
 */
export async function createTestWorkspace(options = {}) {
  const db = new NodeD1Database(':memory:');
  applyMigrationsToNodeDb(db);

  if (options.seedPilot !== false) {
    await seedPilotWorkspace(db);
  }

  const rawEnv = {
    ENVIRONMENT: 'test',
    APP_ORIGIN: TEST_ORIGIN,
    SESSION_TTL_HOURS: '168',
    ENABLE_DEV_AUTH: 'true',
    BOOTSTRAP_ADMIN_EMAIL: 'alex@example.test',
    BOOTSTRAP_ADMIN_NAME: 'Alex Rivera',
    ...(options.envOverrides || {}),
  };

  const app = createKanbanApp({
    resolveDb: () => db,
    resolveRawEnv: () => rawEnv,
  });

  function createSessionAgent() {
    let sessionCookie = null;
    let csrfToken = null;

    async function request(method, path, { body, headers = {}, skipCsrf = false } = {}) {
      const reqHeaders = {
        Accept: 'application/json',
        Origin: TEST_ORIGIN,
        ...headers,
      };

      if (sessionCookie) {
        reqHeaders.Cookie = `${AUTH_CONSTANTS.SESSION_COOKIE_NAME}=${sessionCookie}`;
      }

      const upperMethod = method.toUpperCase();
      if (!['GET', 'HEAD', 'OPTIONS'].includes(upperMethod) && !skipCsrf) {
        reqHeaders[AUTH_CONSTANTS.REQUESTED_WITH_HEADER] =
          AUTH_CONSTANTS.REQUESTED_WITH_VALUE;
        if (csrfToken) {
          reqHeaders[AUTH_CONSTANTS.CSRF_HEADER_NAME] = csrfToken;
        }
      }

      let payloadBody;
      if (body !== undefined) {
        reqHeaders['Content-Type'] = 'application/json';
        payloadBody = JSON.stringify(body);
      }

      const res = await app.request(`${TEST_ORIGIN}${path}`, {
        method: upperMethod,
        headers: reqHeaders,
        body: payloadBody,
      });

      const setCookie = res.headers.get('set-cookie');
      if (setCookie) {
        const match = new RegExp(
          `${AUTH_CONSTANTS.SESSION_COOKIE_NAME}=([^;]+)`
        ).exec(setCookie);
        if (match) {
          sessionCookie = match[1] ? decodeURIComponent(match[1]) : null;
        }
      }

      let json = null;
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        json = await res.json();
      }

      if (json && typeof json.csrfToken === 'string') {
        csrfToken = json.csrfToken;
      }

      return { status: res.status, headers: res.headers, body: json };
    }

    return {
      request,
      get: (path) => request('GET', path),
      post: (path, body, opts) => request('POST', path, { ...opts, body }),
      patch: (path, body, opts) => request('PATCH', path, { ...opts, body }),
      async loginAs(email, displayName) {
        const res = await request('POST', '/auth/dev-login', {
          body: { email, ...(displayName ? { displayName } : {}) },
        });
        return res;
      },
      getCsrfToken: () => csrfToken,
      getSessionCookie: () => sessionCookie,
    };
  }

  return {
    db,
    app,
    createSessionAgent,
    close: () => db.close(),
  };
}
