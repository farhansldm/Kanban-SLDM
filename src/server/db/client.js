/**
 * SLDM Kanban — Unified Database Client Utilities (Cloudflare D1 & Node SQLite)
 * Provides UTC timestamps, keyset pagination cursors, ID generators, and
 * translation of SQLite/D1 constraint & trigger errors into typed AppErrors.
 */

import { AppError, ERROR_CODES, Errors } from '../../shared/errors.js';

/**
 * Returns the current UTC timestamp in ISO-8601 format (e.g. 2026-12-03T10:15:30.123Z).
 * @returns {string}
 */
export function utcNowIso() {
  return new Date().toISOString();
}

/**
 * Returns today's UTC calendar date as YYYY-MM-DD.
 * @returns {string}
 */
export function utcTodayCalendarDate() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Generates a prefixed cryptographically random identifier using Web Crypto API
 * (available natively in both Cloudflare Workers and Node.js 20+).
 * @param {string} prefix - e.g. 'per', 'prj', 'tsk', 'evt', 'ses'
 * @returns {string}
 */
export function generateId(prefix) {
  const uuid = crypto.randomUUID().replace(/-/g, '');
  return `${prefix}_${uuid.slice(0, 20)}`;
}

/**
 * Encodes a keyset pagination cursor matching `ORDER BY last_stage_change_at DESC, id ASC`.
 * Works identically in Workers and Node.js without Buffer dependency.
 * @param {{ lastStageChangeAt: string, id: string }} item
 * @returns {string}
 */
export function encodeBoardCursor({ lastStageChangeAt, id }) {
  const json = JSON.stringify({ t: lastStageChangeAt, id });
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Decodes and validates a keyset pagination cursor.
 * @param {string|null|undefined} token
 * @returns {{ lastStageChangeAt: string, id: string } | null}
 */
export function decodeBoardCursor(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    const base64 = token.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (
      !parsed ||
      typeof parsed.t !== 'string' ||
      typeof parsed.id !== 'string' ||
      !parsed.t ||
      !parsed.id
    ) {
      throw new Error('Malformed cursor fields');
    }
    return { lastStageChangeAt: parsed.t, id: parsed.id };
  } catch {
    throw Errors.validation('Invalid pagination cursor.', { cursor: 'Malformed cursor token.' });
  }
}

/**
 * Maps raw SQLite / Cloudflare D1 trigger & constraint errors into clean AppErrors
 * so concurrent race conditions (like archiving a project mid-edit or demoting the
 * last admin simultaneously) return deterministic domain error codes.
 * @param {unknown} err
 * @returns {AppError}
 */
export function mapDatabaseError(err) {
  if (err instanceof AppError) {
    return err;
  }

  const msg = err && typeof err.message === 'string' ? err.message : String(err || '');

  if (msg.includes('STALE_DIRECTORY')) {
    return new AppError(ERROR_CODES.VERSION_CONFLICT, 409, 'Access or details changed. Refresh and review before saving.');
  }
  if (msg.includes('PROJECT_NAME_TAKEN')) {
    return Errors.validation('This project name is already in use in this area. Check archived projects too.');
  }
  if (msg.includes('OPEN_WORK_CHANGED')) {
    return new AppError(ERROR_CODES.OPEN_TASKS_REQUIRE_TRIAGE, 409,
      'Assignments changed. Reopen the offboarding dialog to review the latest tasks.');
  }
  if (msg.includes('RESTORE_OWNER_INACTIVE')) {
    return new AppError(ERROR_CODES.ASSIGNEE_INACTIVE, 409,
      'An archived In Progress task has an inactive owner. Use the administrator restore action.');
  }
  if (msg.includes('LAST_ADMIN_PROTECTED')) {
    return Errors.lastAdminProtected();
  }
  if (msg.includes('PROJECT_ARCHIVED')) {
    return Errors.projectArchived();
  }
  if (msg.includes('ASSIGNEE_INACTIVE')) {
    return Errors.assigneeInactive();
  }
  if (msg.includes('UNIQUE constraint failed: people.email')) {
    return new AppError(
      ERROR_CODES.DUPLICATE_EMAIL,
      409,
      'A workspace member or invitation with this email already exists.'
    );
  }
  if (msg.includes('CHECK constraint failed')) {
    if (msg.includes('in_progress') || msg.includes('assignee_id')) {
      return Errors.assigneeRequired();
    }
    return Errors.validation('Database constraint check failed for the submitted data.');
  }
  if (msg.includes('FOREIGN KEY constraint failed')) {
    return Errors.validation('Referenced project or teammate record does not exist.');
  }

  return new AppError(
    ERROR_CODES.INTERNAL_ERROR,
    500,
    'A database error occurred while processing the request.'
  );
}

/**
 * Executes an array of prepared D1 statements atomically via `db.batch()`,
 * translating any trigger/constraint failure into a clean AppError.
 * @param {object} db - Cloudflare D1 binding or NodeD1Database adapter
 * @param {Array<object>} statements
 */
export async function runAtomicBatch(db, statements) {
  try {
    return await db.batch(statements);
  } catch (err) {
    throw mapDatabaseError(err);
  }
}
