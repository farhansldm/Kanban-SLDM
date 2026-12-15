/**
 * SLDM Kanban — HttpOnly Session Cookie & Session Lifecycle Manager
 */

import { AUTH_CONSTANTS } from '../../shared/constants.js';
import { insertSession } from '../db/repositories/sessions.repo.js';
import { generateOpaqueToken, sha256Hex } from './crypto.js';

/**
 * Reads a named cookie from a standard HTTP Cookie request header.
 * @param {string|undefined|null} cookieHeader
 * @param {string} cookieName
 * @returns {string|null}
 */
export function readCookieValue(cookieHeader, cookieName = AUTH_CONSTANTS.SESSION_COOKIE_NAME) {
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return null;
  }
  const parts = cookieHeader.split(';');
  for (const rawPart of parts) {
    const trimmed = rawPart.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    if (key === cookieName) {
      try {
        return decodeURIComponent(trimmed.slice(eqIdx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Formats an HttpOnly, SameSite=Lax session Set-Cookie header string.
 * @param {string} rawToken
 * @param {{ sessionTtlSeconds: number, isSecureCookie: boolean }} env
 * @returns {string}
 */
export function serializeSessionCookie(rawToken, env) {
  const directives = [
    `${AUTH_CONSTANTS.SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${env.sessionTtlSeconds}`,
  ];
  if (env.isSecureCookie) {
    directives.push('Secure');
  }
  return directives.join('; ');
}

/**
 * Formats a Set-Cookie header that immediately expires and clears the session cookie.
 * @param {{ isSecureCookie: boolean }} env
 * @returns {string}
 */
export function serializeClearSessionCookie(env) {
  const directives = [
    `${AUTH_CONSTANTS.SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (env && env.isSecureCookie) {
    directives.push('Secure');
  }
  return directives.join('; ');
}

/**
 * Issues a fresh opaque session token, stores its SHA-256 digest in `sessions`,
 * and returns both the Set-Cookie header value and session metadata.
 * @param {object} db
 * @param {object} env
 * @param {string} personId
 * @param {{ userAgent?: string|null, ipAddress?: string|null }} [meta]
 */
export async function issueSessionForPerson(db, env, personId, meta = {}) {
  const rawToken = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);
  const tokenDigest = await sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + env.sessionTtlSeconds * 1000).toISOString();

  const session = await insertSession(db, {
    tokenDigest,
    personId,
    csrfToken,
    expiresAt,
    userAgent: meta.userAgent || null,
    ipAddress: meta.ipAddress || null,
  });

  return {
    rawToken,
    cookieHeader: serializeSessionCookie(rawToken, env),
    session,
  };
}
