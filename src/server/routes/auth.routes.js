/**
 * SLDM Kanban — Authentication Routes (`/auth/*`)
 *
 * - GET  /auth/config        -> Public sign-in provider configuration
 * - GET  /auth/google/login  -> Starts Google Workspace OIDC + PKCE redirect
 * - GET  /auth/callback      -> Validates OIDC state & ID token, binds invite, sets HttpOnly cookie
 * - POST /auth/dev-login     -> Isolated test login (404 in staging & production)
 * - POST /auth/logout        -> Revokes session digest & clears HttpOnly cookie
 */

import { Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { timingSafeEqualString } from '../auth/crypto.js';
import { AppError, Errors } from '../../shared/errors.js';
import { validateEmail } from '../../shared/validators.js';
import {
  createGoogleAuthorizationUrl,
  sanitizeReturnToPath,
  verifyGoogleCallback,
} from '../auth/google-oidc.js';
import {
  issueSessionForPerson,
  serializeClearSessionCookie,
} from '../auth/session.js';
import {
  authenticateVerifiedIdentity,
  ensureBootstrapAdminIfEmpty,
} from '../db/repositories/people.repo.js';
import { revokeSessionByDigest } from '../db/repositories/sessions.repo.js';

export const authRoutes = new Hono();

/**
 * GET /auth/config
 * Returns available sign-in capabilities for the Login screen.
 */
authRoutes.get('/config', async (c) => {
  const env = c.get('appEnv');

  return c.json({
    passwordMode: Boolean(c.get('newCode')),
    firstAdmin: Boolean(c.get('newCode')) && !c.get('db').sqlite.prepare('SELECT 1 FROM people LIMIT 1').get(),
    googleConfigured: env.googleConfigured,
    allowedHostedDomain: env.googleAllowedHd,
    devAuthEnabled: env.devAuthEnabled,
    environment: env.environment,
  });
});

/**
 * GET /auth/google/login
 * Redirects user to Google Workspace OIDC consent/account chooser with PKCE + state.
 */
authRoutes.get('/google/login', async (c) => {
  const db = c.get('db');
  const env = c.get('appEnv');
  const returnTo = sanitizeReturnToPath(c.req.query('returnTo') || '/');

  const authorizationUrl = await createGoogleAuthorizationUrl(db, env, returnTo);
  setCookie(c, 'sldm_oauth', new URL(authorizationUrl).searchParams.get('state'), {
    httpOnly: true, secure: env.isSecureCookie, sameSite: 'Lax', path: '/auth/callback', maxAge: 600,
  });
  return c.redirect(authorizationUrl, 302);
});

/**
 * GET /auth/callback
 * OIDC Redirect URI handler. Validates state, exchanges code, verifies ID token,
 * matches/activates SLDM membership, sets HttpOnly session cookie, and redirects.
 */
authRoutes.get('/callback', async (c) => {
  const db = c.get('db');
  const env = c.get('appEnv');

  try {
    const state = c.req.query('state');
    if (!env.googleConfigured || !timingSafeEqualString(getCookie(c, 'sldm_oauth'), state)) {
      throw Errors.oauthStateInvalid();
    }
    setCookie(c, 'sldm_oauth', '', {
      httpOnly: true, secure: env.isSecureCookie, sameSite: 'Lax', path: '/auth/callback', maxAge: 0,
    });
    const verifiedIdentity = await verifyGoogleCallback(db, env, {
      code: c.req.query('code') || null,
      state: c.req.query('state') || null,
      error: c.req.query('error') || null,
    });

    await ensureBootstrapAdminIfEmpty(db, env);
    const person = await authenticateVerifiedIdentity(db, verifiedIdentity);

    const { cookieHeader } = await issueSessionForPerson(db, env, person.id, {
      userAgent: c.req.header('user-agent') || null,
      ipAddress: c.get('peer'),
    });

    c.header('Set-Cookie', cookieHeader, { append: true });
    return c.redirect(verifiedIdentity.returnTo || '/', 302);
  } catch (err) {
    const appErr =
      err instanceof AppError
        ? err
        : Errors.oauthStateInvalid('Unable to complete sign-in. Please try again.');

    const loginRedirect = new URL('/login', new URL(c.req.url).origin);
    loginRedirect.searchParams.set('authError', appErr.code);
    return c.redirect(`${loginRedirect.pathname}${loginRedirect.search}`, 302);
  }
});

/**
 * POST /auth/dev-login
 * Local development & automated integration test sign-in endpoint.
 * Strictly disabled (returns 404) whenever `env.devAuthEnabled` is false.
 */
authRoutes.post('/dev-login', async (c) => {
  const env = c.get('appEnv');
  if (!env.devAuthEnabled) {
    throw Errors.notFound('Endpoint');
  }

  const db = c.get('db');
  await ensureBootstrapAdminIfEmpty(db, env);

  let body;
  try {
    body = await c.req.json();
  } catch {
    throw Errors.validation('Expected JSON request body with email.');
  }

  const email = validateEmail(body && body.email);

  const existing = await db
    .prepare('SELECT provider_issuer, provider_subject, display_name FROM people WHERE email = ?')
    .bind(email)
    .first();

  const issuer =
    (existing && existing.provider_issuer) || 'https://dev-auth.sldm.local';
  const subject =
    (existing && existing.provider_subject) || `dev-sub-${email}`;

  const person = await authenticateVerifiedIdentity(db, {
    issuer,
    subject,
    email,
    displayName: (body && body.displayName) || (existing && existing.display_name) || '',
  });

  const { cookieHeader, session } = await issueSessionForPerson(db, env, person.id, {
    userAgent: c.req.header('user-agent') || 'dev-auth',
    ipAddress: '127.0.0.1',
  });

  c.header('Set-Cookie', cookieHeader);
  return c.json({
    authenticated: true,
    user: person,
    csrfToken: session.csrfToken,
  });
});

/**
 * POST /auth/logout
 * Ends the server session and clears the HttpOnly session cookie.
 */
authRoutes.post('/logout', async (c) => {
  const db = c.get('db');
  const env = c.get('appEnv');
  const tokenDigest = c.get('tokenDigest');

  if (tokenDigest) {
    await revokeSessionByDigest(db, tokenDigest);
  }

  c.header('Set-Cookie', serializeClearSessionCookie(env));
  return c.json({ ok: true });
});
