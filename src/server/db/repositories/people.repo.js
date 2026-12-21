/**
 * SLDM Kanban — People & Access Repository (Pure JavaScript)
 *
 * Implements Blueprint Section 3 & Section 5 + Guided Offboarding:
 * - Pending work-email invitation & first verified login binding (`provider_issuer` + `provider_subject`)
 * - Subsequent sign-in resolution strictly by bound identity
 * - Atomic last-admin protection
 * - Guided offboarding when deactivating a teammate who owns open tasks
 *   (atomically reassigns open tasks OR returns In Progress cards to Pending + revokes sessions)
 */

import {
  OFFBOARD_TASK_ACTIONS,
  PERSON_ROLES,
  PERSON_STATUS,
  TASK_EVENT_TYPES,
  TASK_STATUS,
} from '../../../shared/constants.js';
import { AppError, ERROR_CODES, Errors } from '../../../shared/errors.js';
import { normalizeEmail } from '../../../shared/validators.js';
import {
  generateId,
  mapDatabaseError,
  runAtomicBatch,
  utcNowIso,
} from '../client.js';

function mapPersonRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    isBoundToProvider: Boolean(row.provider_subject),
    invitedBy: row.invited_by || null,
    activatedAt: row.activated_at || null,
    deactivatedAt: row.deactivated_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.open_pending_count !== undefined
      ? {
          taskCounts: {
            pending: Number(row.open_pending_count || 0),
            inProgress: Number(row.open_in_progress_count || 0),
            done: Number(row.done_count || 0),
            openTotal:
              Number(row.open_pending_count || 0) +
              Number(row.open_in_progress_count || 0),
          },
        }
      : {}),
  };
}

/**
 * If the database has zero people and BOOTSTRAP_ADMIN_EMAIL is configured,
 * seeds the initial pending Admin record so the first owner can sign in cleanly.
 * @param {object} db
 * @param {{ bootstrapAdminEmail?: string|null, bootstrapAdminName?: string }} env
 */
export async function ensureBootstrapAdminIfEmpty(db, env) {
  if (!env || !env.bootstrapAdminEmail) return;
  const email = normalizeEmail(env.bootstrapAdminEmail);
  if (!email || !email.includes('@')) return;

  const now = utcNowIso();
  const id = generateId('per');
  const displayName = (env.bootstrapAdminName || 'SLDM Admin').slice(0, 120);

  await db
    .prepare(
      `INSERT OR IGNORE INTO people (
        id, email, display_name, role, status,
        provider_issuer, provider_subject, invited_by,
        activated_at, deactivated_at, created_at, updated_at
      ) SELECT ?, ?, ?, 'admin', 'pending', NULL, NULL, NULL, NULL, NULL, ?, ?
        WHERE NOT EXISTS (SELECT 1 FROM people)`
    )
    .bind(id, email, displayName, now, now)
    .run();
}

/**
 * Resolves a verified identity from Google OIDC (or local dev auth in development)
 * against the SLDM `people` table:
 * 1. Matches already-bound `(provider_issuer, provider_subject)` first.
 * 2. Otherwise matches normalized `email` against a `pending` invitation and
 *    atomically binds the provider identity and flips status -> `active`.
 * 3. Denies uninvited emails and `inactive` accounts.
 *
 * @param {object} db
 * @param {{ issuer: string, subject: string, email: string, displayName?: string }} identity
 */
export async function authenticateVerifiedIdentity(db, identity) {
  const email = normalizeEmail(identity.email);
  const now = utcNowIso();

  // 1. Check already-bound provider identity first ("Once bound, use that identity for future sign-ins")
  const boundRow = await db
    .prepare(
      `SELECT * FROM people
       WHERE provider_issuer = ? AND provider_subject = ?
       LIMIT 1`
    )
    .bind(identity.issuer, identity.subject)
    .first();

  if (boundRow) {
    if (boundRow.status === PERSON_STATUS.INACTIVE) {
      throw Errors.inactiveAccount(boundRow.email);
    }
    return mapPersonRow(boundRow);
  }

  // 2. Match normalized email against pending invitation
  const emailRow = await db
    .prepare('SELECT * FROM people WHERE email = ? LIMIT 1')
    .bind(email)
    .first();

  if (!emailRow) {
    throw Errors.uninvitedAccount(email);
  }

  if (emailRow.status === PERSON_STATUS.INACTIVE) {
    throw Errors.inactiveAccount(emailRow.email);
  }

  if (
    emailRow.provider_subject &&
    (emailRow.provider_issuer !== identity.issuer ||
      emailRow.provider_subject !== identity.subject)
  ) {
    throw new AppError(
      ERROR_CODES.IDENTITY_MISMATCH,
      403,
      'This workspace email is already bound to a different sign-in identity. Ask an admin for assistance.'
    );
  }

  // Claim pending invitation (or bind unbound active seed account) atomically
  const resolvedName =
    emailRow.display_name && emailRow.display_name.trim()
      ? emailRow.display_name
      : (identity.displayName || email.split('@')[0]).slice(0, 120);

  const updateRes = await db
    .prepare(
      `UPDATE people
       SET provider_issuer = ?,
           provider_subject = ?,
           display_name = ?,
           status = 'active',
           activated_at = COALESCE(activated_at, ?),
           deactivated_at = NULL,
           updated_at = ?
       WHERE id = ?
         AND provider_subject IS NULL
         AND status IN ('pending', 'active')`
    )
    .bind(identity.issuer, identity.subject, resolvedName, now, now, emailRow.id)
    .run();

  if (!updateRes.meta || updateRes.meta.changes === 0) {
    throw new AppError(
      ERROR_CODES.IDENTITY_MISMATCH,
      409,
      'Invitation was already claimed by another concurrent sign-in.'
    );
  }

  const activatedRow = await db
    .prepare('SELECT * FROM people WHERE id = ?')
    .bind(emailRow.id)
    .first();

  return mapPersonRow(activatedRow);
}

/**
 * Lists all people in the workspace ordered by active status, role, and name,
 * including live open/completed task counts in active projects.
 * @param {object} db
 */
export async function listPeople(db) {
  const { results } = await db
    .prepare(
      `SELECT
        p.*,
        SUM(CASE WHEN t.id IS NOT NULL AND pr.archived_at IS NULL AND t.status = 'pending' THEN 1 ELSE 0 END) AS open_pending_count,
        SUM(CASE WHEN t.id IS NOT NULL AND pr.archived_at IS NULL AND t.status = 'in_progress' THEN 1 ELSE 0 END) AS open_in_progress_count,
        SUM(CASE WHEN t.id IS NOT NULL AND t.status = 'done' THEN 1 ELSE 0 END) AS done_count
      FROM people p
      LEFT JOIN tasks t ON t.assignee_id = p.id
      LEFT JOIN projects pr ON pr.id = t.project_id
      GROUP BY p.id
      ORDER BY
        CASE p.status
          WHEN 'active' THEN 0
          WHEN 'pending' THEN 1
          ELSE 2
        END ASC,
        CASE p.role WHEN 'admin' THEN 0 ELSE 1 END ASC,
        p.display_name COLLATE NOCASE ASC`
    )
    .all();

  const people = results.map(mapPersonRow);
  const assignablePeople = people.filter((p) => p.status === PERSON_STATUS.ACTIVE);

  return { people, assignablePeople };
}

/**
 * Fetches a single person record by ID.
 * @param {object} db
 * @param {string} personId
 */
export async function getPersonById(db, personId) {
  const row = await db
    .prepare('SELECT * FROM people WHERE id = ? LIMIT 1')
    .bind(personId)
    .first();
  return mapPersonRow(row);
}

/**
 * Lists open (`pending` and `in_progress`) tasks in active projects owned by `personId`.
 * Used both before deactivation and inside the Guided Offboarding Modal.
 * @param {object} db
 * @param {string} personId
 */
export async function listOpenTasksForPerson(db, personId) {
  const { results } = await db
    .prepare(
      `SELECT
        t.id,
        t.title,
        t.status,
        t.due_date,
        t.version,
        t.project_id,
        pr.title AS project_title,
        pr.area AS project_area
      FROM tasks t
      INNER JOIN projects pr ON pr.id = t.project_id
      WHERE t.assignee_id = ?
        AND t.status IN ('pending', 'in_progress')
        AND pr.archived_at IS NULL
      ORDER BY
        CASE t.status WHEN 'in_progress' THEN 0 ELSE 1 END ASC,
        t.last_stage_change_at DESC,
        t.id ASC`
    )
    .bind(personId)
    .all();

  return results.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    dueDate: r.due_date || null,
    version: r.version,
    projectId: r.project_id,
    projectTitle: r.project_title,
    projectArea: r.project_area,
  }));
}

/**
 * Adds a staff member invitation by normalized work email (`status = 'pending'`).
 * @param {object} db
 * @param {{ email: string, displayName: string, role: string }} payload
 * @param {string} actorId
 */
export async function invitePerson(db, payload, actorId) {
  const existing = await db
    .prepare('SELECT id, email, status FROM people WHERE email = ? LIMIT 1')
    .bind(payload.email)
    .first();

  if (existing) {
    throw Errors.duplicateEmail(payload.email);
  }

  const id = generateId('per');
  const now = utcNowIso();

  try {
    await db
      .prepare(
        `INSERT INTO people (
          id, email, display_name, role, status,
          provider_issuer, provider_subject, invited_by,
          activated_at, deactivated_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'pending', NULL, NULL, ?, NULL, NULL, ?, ?)`
      )
      .bind(id, payload.email, payload.displayName, payload.role, actorId, now, now)
      .run();
  } catch (err) {
    throw mapDatabaseError(err);
  }

  return getPersonById(db, id);
}

/**
 * Updates a person's displayName, role, or status (`active` / `inactive`),
 * enforcing last-admin safety, revoking active sessions on deactivation,
 * and atomically resolving any open tasks during offboarding.
 *
 * @param {object} db
 * @param {string} personId
 * @param {{
 *   displayName?: string,
 *   role?: string,
 *   status?: string,
 *   openTaskAction?: 'reassign' | 'return_to_pending',
 *   reassignToId?: string
 * }} patch
 * @param {string} actorId
 */
export async function updatePerson(db, personId, patch, actorId) {
  const target = await db
    .prepare('SELECT * FROM people WHERE id = ? LIMIT 1')
    .bind(personId)
    .first();

  if (!target) {
    throw Errors.notFound('Team member');
  }

  const nextDisplayName =
    patch.displayName !== undefined ? patch.displayName : target.display_name;
  const nextRole = patch.role !== undefined ? patch.role : target.role;

  let nextStatus = target.status;
  if (patch.status !== undefined) {
    if (target.status === PERSON_STATUS.PENDING && patch.status === PERSON_STATUS.ACTIVE) {
      throw Errors.validation(
        'Pending invitations activate automatically when the invited teammate signs in with their verified work email.',
        { status: 'Cannot manually activate an unclaimed email invitation.' }
      );
    }
    nextStatus = patch.status;
  }

  // Explicit pre-check for Last Active Admin protection (backed up by SQLite trigger)
  const wasActiveAdmin =
    target.role === PERSON_ROLES.ADMIN && target.status === PERSON_STATUS.ACTIVE;
  const staysActiveAdmin =
    nextRole === PERSON_ROLES.ADMIN && nextStatus === PERSON_STATUS.ACTIVE;

  if (wasActiveAdmin && !staysActiveAdmin) {
    const otherAdmins = await db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM people
         WHERE role = 'admin' AND status = 'active' AND id != ?`
      )
      .bind(personId)
      .first();

    if (!otherAdmins || Number(otherAdmins.count) === 0) {
      throw Errors.lastAdminProtected();
    }
  }

  const now = new Date(Math.max(Date.now(), Date.parse(target.updated_at) + 1)).toISOString();
  const isDeactivating =
    target.status !== PERSON_STATUS.INACTIVE && nextStatus === PERSON_STATUS.INACTIVE;
  const isReactivating =
    target.status === PERSON_STATUS.INACTIVE && nextStatus === PERSON_STATUS.ACTIVE;

  const statements = [];

  if (isDeactivating) {
    const openTasks = await listOpenTasksForPerson(db, personId);

    if (openTasks.length > 0 && !patch.openTaskAction) {
      const inProgressCount = openTasks.filter((t) => t.status === TASK_STATUS.IN_PROGRESS).length;
      const pendingCount = openTasks.filter((t) => t.status === TASK_STATUS.PENDING).length;
      throw Errors.openTasksRequireTriage({
        personId,
        displayName: target.display_name,
        counts: {
          openTotal: openTasks.length,
          inProgress: inProgressCount,
          pending: pendingCount,
        },
        openTasks,
      });
    }

    if (openTasks.length > 0) {
      if (patch.openTaskAction === OFFBOARD_TASK_ACTIONS.REASSIGN) {
        if (!patch.reassignToId || patch.reassignToId === personId) {
          throw Errors.validation('Choose a different active teammate to receive open tasks.', {
            reassignToId: 'Select an active teammate.',
          });
        }
        const replacement = await db
          .prepare('SELECT id, status FROM people WHERE id = ? LIMIT 1')
          .bind(patch.reassignToId)
          .first();

        if (!replacement || replacement.status !== PERSON_STATUS.ACTIVE) {
          throw Errors.assigneeInactive();
        }

        // Reassign open tasks BEFORE flipping `target` to inactive so triggers stay satisfied
        for (const task of openTasks) {
          const nextVersion = task.version + 1;
          statements.push(
            db
              .prepare(
                `UPDATE tasks
                 SET assignee_id = ?, updated_at = ?, version = ?
                 WHERE id = ? AND version = ?`
              )
              .bind(replacement.id, now, nextVersion, task.id, task.version)
          );
          statements.push(
            db
              .prepare(
                `INSERT INTO task_events (
                  id, task_id, actor_id, event_type,
                  old_status, new_status, old_assignee_id, new_assignee_id,
                  task_version, created_at
                )
                SELECT ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?
                WHERE changes() = 1`
              )
              .bind(
                generateId('evt'),
                task.id,
                actorId,
                TASK_EVENT_TYPES.ASSIGNEE_CHANGED,
                personId,
                replacement.id,
                nextVersion,
                now
              )
          );
        }
      } else if (patch.openTaskAction === OFFBOARD_TASK_ACTIONS.RETURN_TO_PENDING) {
        for (const task of openTasks) {
          const nextVersion = task.version + 1;
          const wasInProgress = task.status === TASK_STATUS.IN_PROGRESS;

          statements.push(
            db
              .prepare(
                `UPDATE tasks
                 SET status = 'pending',
                     assignee_id = NULL,
                     completed_at = NULL,
                     updated_at = ?,
                     last_stage_change_at = CASE WHEN status != 'pending' THEN ? ELSE last_stage_change_at END,
                     version = ?
                 WHERE id = ? AND version = ?`
              )
              .bind(now, now, nextVersion, task.id, task.version)
          );

          statements.push(
            db
              .prepare(
                `INSERT INTO task_events (
                  id, task_id, actor_id, event_type,
                  old_status, new_status, old_assignee_id, new_assignee_id,
                  task_version, created_at
                )
                SELECT ?, ?, ?, ?, NULL, NULL, ?, NULL, ?, ?
                WHERE changes() = 1`
              )
              .bind(
                generateId('evt'),
                task.id,
                actorId,
                TASK_EVENT_TYPES.ASSIGNEE_CHANGED,
                personId,
                nextVersion,
                now
              )
          );

          if (wasInProgress) {
            statements.push(
              db
                .prepare(
                  `INSERT INTO task_events (
                    id, task_id, actor_id, event_type,
                    old_status, new_status, old_assignee_id, new_assignee_id,
                    task_version, created_at
                  )
                  SELECT ?, ?, ?, ?, 'in_progress', 'pending', NULL, NULL, ?, ?
                  WHERE changes() = 1`
                )
                .bind(
                  generateId('evt'),
                  task.id,
                  actorId,
                  TASK_EVENT_TYPES.STATUS_CHANGED,
                  nextVersion,
                  now
                )
            );
          }
        }
      }
    }
  }

  let nextDeactivatedAt = target.deactivated_at;
  let nextActivatedAt = target.activated_at;

  if (isDeactivating) {
    nextDeactivatedAt = now;
  } else if (isReactivating) {
    nextDeactivatedAt = null;
    // If they had previously bound an identity, keep status='active';
    // if never bound yet, return to 'pending' so they bind on first login.
    if (!target.provider_subject) {
      nextStatus = PERSON_STATUS.PENDING;
    } else if (!nextActivatedAt) {
      nextActivatedAt = now;
    }
  }

  statements.push(
    db
      .prepare(
        `UPDATE people
         SET display_name = ?,
             role = ?,
             status = ?,
             activated_at = ?,
             deactivated_at = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .bind(
        nextDisplayName,
        nextRole,
        nextStatus,
        nextActivatedAt,
        nextDeactivatedAt,
        now,
        personId
      )
  );

  if (isDeactivating) {
    // Immediately revoke every active session so open browser tabs lose access
    statements.push(
      db
        .prepare(
          'UPDATE sessions SET revoked_at = ? WHERE person_id = ? AND revoked_at IS NULL'
        )
        .bind(now, personId)
    );
  }

  statements.unshift(db.prepare('INSERT INTO admin_changes (actor, kind, target, expected) VALUES (?, ?, ?, ?)')
    .bind(actorId, 'people', personId, patch.expectedUpdatedAt ?? target.updated_at));
  statements.push(db.prepare('DELETE FROM admin_changes WHERE target = ?').bind(personId));
  await runAtomicBatch(db, statements);

  return getPersonById(db, personId);
}
