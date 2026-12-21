/**
 * SLDM Kanban — Sessions Repository (Pure JavaScript)
 * Stores and validates opaque SHA-256 session token digests in SQL.
 */

import { generateId, mapDatabaseError, utcNowIso } from '../client.js';

const TOUCH_INTERVAL_MS = 5 * 60 * 1000; // Throttle last_seen_at writes to every 5 mins

/**
 * Inserts a newly authenticated session row storing ONLY the token digest.
 * @param {object} db
 * @param {{
 *   tokenDigest: string,
 *   personId: string,
 *   csrfToken: string,
 *   expiresAt: string,
 *   userAgent?: string|null,
 *   ipAddress?: string|null
 * }} params
 */
export async function insertSession(db, params) {
  const id = generateId('ses');
  const now = utcNowIso();
  const userAgent = params.userAgent ? String(params.userAgent).slice(0, 300) : null;
  const ipAddress = params.ipAddress ? String(params.ipAddress).slice(0, 100) : null;

  try {
    await db
      .prepare(
        `INSERT INTO sessions (
          id, token_digest, person_id, csrf_token,
          user_agent, ip_address, created_at, expires_at, last_seen_at, revoked_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
      )
      .bind(
        id,
        params.tokenDigest,
        params.personId,
        params.csrfToken,
        userAgent,
        ipAddress,
        now,
        params.expiresAt,
        now
      )
      .run();
  } catch (err) {
    throw mapDatabaseError(err);
  }

  return {
    id,
    personId: params.personId,
    csrfToken: params.csrfToken,
    createdAt: now,
    expiresAt: params.expiresAt,
    lastSeenAt: now,
  };
}

/**
 * Looks up an active, non-expired session by token digest along with the
 * owning person record so deactivated accounts are caught immediately.
 * @param {object} db
 * @param {string} tokenDigest
 */
export async function findSessionWithPersonByDigest(db, tokenDigest) {
  if (!tokenDigest || tokenDigest.length !== 64) {
    return null;
  }

  const now = utcNowIso();
  const row = await db
    .prepare(
      `SELECT
        s.id AS session_id,
        s.person_id AS session_person_id,
        s.csrf_token AS session_csrf_token,
        s.created_at AS session_created_at,
        s.expires_at AS session_expires_at,
        s.last_seen_at AS session_last_seen_at,
        s.revoked_at AS session_revoked_at,
        p.id AS person_id,
        p.email AS person_email,
        p.display_name AS person_display_name,
        p.role AS person_role,
        p.status AS person_status,
        p.activated_at AS person_activated_at,
        p.deactivated_at AS person_deactivated_at
      FROM sessions s
      INNER JOIN people p ON p.id = s.person_id
      WHERE s.token_digest = ?
      LIMIT 1`
    )
    .bind(tokenDigest)
    .first();

  if (!row) return null;
  if (row.session_revoked_at !== null) return null;
  if (row.session_expires_at <= now) return null;

  return {
    session: {
      id: row.session_id,
      personId: row.session_person_id,
      csrfToken: row.session_csrf_token,
      createdAt: row.session_created_at,
      expiresAt: row.session_expires_at,
      lastSeenAt: row.session_last_seen_at,
    },
    person: {
      id: row.person_id,
      email: row.person_email,
      displayName: row.person_display_name,
      role: row.person_role,
      status: row.person_status,
      activatedAt: row.person_activated_at,
      deactivatedAt: row.person_deactivated_at,
    },
  };
}

/**
 * Updates `last_seen_at` if more than 5 minutes have elapsed since last touch.
 * Avoids unnecessary database writes on rapid board requests.
 * @param {object} db
 * @param {{ id: string, lastSeenAt: string }} session
 */
export async function maybeTouchSession(db, session) {
  const lastSeenMs = Date.parse(session.lastSeenAt || '');
  if (Number.isFinite(lastSeenMs) && Date.now() - lastSeenMs < TOUCH_INTERVAL_MS) {
    return;
  }
  const now = utcNowIso();
  await db
    .prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ? AND revoked_at IS NULL')
    .bind(now, session.id)
    .run();
}

/**
 * Revokes a single session by its SHA-256 token digest (used on Sign Out).
 * @param {object} db
 * @param {string} tokenDigest
 */
export async function revokeSessionByDigest(db, tokenDigest) {
  if (!tokenDigest || tokenDigest.length !== 64) return;
  const now = utcNowIso();
  await db
    .prepare('UPDATE sessions SET revoked_at = ? WHERE token_digest = ? AND revoked_at IS NULL')
    .bind(now, tokenDigest)
    .run();
}

/**
 * Revokes all active sessions belonging to a person (used on account deactivation).
 * @param {object} db
 * @param {string} personId
 */
export async function revokeAllSessionsForPerson(db, personId) {
  const now = utcNowIso();
  await db
    .prepare('UPDATE sessions SET revoked_at = ? WHERE person_id = ? AND revoked_at IS NULL')
    .bind(now, personId)
    .run();
}

/**
 * Cleans up expired OAuth states and long-expired sessions opportunistically.
 * @param {object} db
 */
export async function purgeExpiredAuthArtifacts(db) {
  const now = utcNowIso();
  await db.batch([
    db.prepare('DELETE FROM oauth_states WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
  ]);
}
