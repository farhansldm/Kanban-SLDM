/**
 * SLDM Kanban — Same-Origin & CSRF Protection Middleware
 *
 * Enforces defense-in-depth on every state-changing HTTP method:
 * 1. Rejects cross-site `Sec-Fetch-Site` headers
 * 2. Validates `Origin` header (when supplied by browser) matches the host/configured origin
 * 3. Requires custom `X-Requested-With: SLDMKanbanHttpClient` header
 * 4. Validates `X-CSRF-Token` against the active server session's `csrfToken`
 */

import { AUTH_CONSTANTS } from '../../shared/constants.js';
import { Errors } from '../../shared/errors.js';
import { timingSafeEqualString } from '../auth/crypto.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export async function csrfProtectionMiddleware(c, next) {
  if (SAFE_METHODS.has(c.req.method.toUpperCase())) {
    return next();
  }

  const secFetchSite = c.req.header('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    throw Errors.csrfInvalid('Cross-site state-changing requests are not permitted.');
  }

  const originHeader = c.req.header('origin');
  if (originHeader) {
    const reqOrigin = new URL(c.req.url).origin;
    const appEnv = c.get('appEnv');
    const allowedOrigins = new Set([reqOrigin, appEnv.appOrigin]);
    if (appEnv.environment === 'development' || appEnv.environment === 'test') {
      allowedOrigins.add('http://localhost:5173');
      allowedOrigins.add('http://127.0.0.1:5173');
      allowedOrigins.add('http://localhost:8787');
      allowedOrigins.add('http://127.0.0.1:8787');
    }
    if (!allowedOrigins.has(originHeader)) {
      throw Errors.csrfInvalid('Request Origin does not match workspace origin.');
    }
  }

  const requestedWith = c.req.header(AUTH_CONSTANTS.REQUESTED_WITH_HEADER);
  if (requestedWith !== AUTH_CONSTANTS.REQUESTED_WITH_VALUE) {
    throw Errors.csrfInvalid('Missing required same-origin client verification header.');
  }

  // Verify per-session CSRF token whenever an authenticated session is active
  const session = c.get('session');
  const path = new URL(c.req.url).pathname;
  if (session && path !== '/auth/dev-login') {
    const csrfHeader = c.req.header(AUTH_CONSTANTS.CSRF_HEADER_NAME) || '';
    if (!timingSafeEqualString(csrfHeader, session.csrfToken)) {
      throw Errors.csrfInvalid('Invalid or expired CSRF token. Refresh the page and retry.');
    }
  }

  return next();
}
