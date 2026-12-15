/**
 * SLDM Kanban — Session Authentication & Server-Derived RBAC Middleware
 *
 * Derives actor identity and role strictly from the server-side session digest
 * joined against `people`. Immediately revokes access if an account is deactivated.
 */

import { PERSON_ROLES, PERSON_STATUS } from '../../shared/constants.js';
import { Errors } from '../../shared/errors.js';
import { sha256Hex } from '../auth/crypto.js';
import { readCookieValue, serializeClearSessionCookie } from '../auth/session.js';
import {
  findSessionWithPersonByDigest,
  maybeTouchSession,
  revokeSessionByDigest,
} from '../db/repositories/sessions.repo.js';

/**
 * Resolves the authenticated session & active person onto `c` if a valid
 * `sldm_session` cookie is present. Revokes and clears stale/deactivated sessions.
 */
export async function resolveSessionMiddleware(c, next) {
  const cookieHeader = c.req.header('cookie');
  const rawToken = readCookieValue(cookieHeader);

  if (!rawToken) {
    c.set('person', null);
    c.set('session', null);
    c.set('tokenDigest', null);
    return next();
  }

  const db = c.get('db');
  const env = c.get('appEnv');
  const tokenDigest = await sha256Hex(rawToken);
  const found = await findSessionWithPersonByDigest(db, tokenDigest);

  if (!found) {
    c.header('Set-Cookie', serializeClearSessionCookie(env));
    c.set('person', null);
    c.set('session', null);
    c.set('tokenDigest', null);
    return next();
  }

  // Immediate real-time revocation when an admin deactivates a user
  if (found.person.status !== PERSON_STATUS.ACTIVE) {
    await revokeSessionByDigest(db, tokenDigest);
    c.header('Set-Cookie', serializeClearSessionCookie(env));
    throw Errors.inactiveAccount(found.person.email);
  }

  await maybeTouchSession(db, found.session);

  c.set('person', found.person);
  c.set('session', found.session);
  c.set('tokenDigest', tokenDigest);

  return next();
}

/**
 * Requires an active authenticated workspace member (Member or Admin).
 */
export async function requireMember(c, next) {
  const person = c.get('person');
  if (!person || person.status !== PERSON_STATUS.ACTIVE) {
    throw Errors.unauthorized();
  }
  return next();
}

/**
 * Requires an active authenticated workspace Admin.
 */
export async function requireAdmin(c, next) {
  const person = c.get('person');
  if (!person || person.status !== PERSON_STATUS.ACTIVE) {
    throw Errors.unauthorized();
  }
  if (person.role !== PERSON_ROLES.ADMIN) {
    throw Errors.forbidden('Only workspace Admins can manage people, roles, and projects.');
  }
  return next();
}
