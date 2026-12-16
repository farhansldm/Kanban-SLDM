/**
 * SLDM Kanban — Projects & Normalized Project Labels Repository (Pure JS)
 *
 * Implements Blueprint Section 2, Section 3 & Section 5:
 * - Each project belongs to one work area (Websites, Marketing, Internal)
 * - Platform & channel tags stored in `project_labels` with UNIQUE(project_id, label)
 * - Admins can create, edit, archive, and restore projects
 * - Archived projects open read-only until restored
 */

import { Errors } from '../../../shared/errors.js';
import { generateId, runAtomicBatch, utcNowIso } from '../client.js';

function hydrateProjects(projectRows, labelRows) {
  const labelsByProject = new Map();
  for (const lr of labelRows) {
    if (!labelsByProject.has(lr.project_id)) {
      labelsByProject.set(lr.project_id, []);
    }
    labelsByProject.get(lr.project_id).push(lr.label);
  }

  return projectRows.map((row) => {
    const pendingCount = Number(row.pending_count || 0);
    const inProgressCount = Number(row.in_progress_count || 0);
    const doneCount = Number(row.done_count || 0);
    return {
      id: row.id,
      title: row.title,
      area: row.area,
      description: row.description || '',
      labels: labelsByProject.get(row.id) || [],
      createdBy: row.created_by,
      createdByName: row.created_by_name || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      archivedAt: row.archived_at || null,
      isArchived: Boolean(row.archived_at),
      isReadOnly: Boolean(row.archived_at),
      taskCounts: {
        pending: pendingCount,
        inProgress: inProgressCount,
        done: doneCount,
        total: pendingCount + inProgressCount + doneCount,
      },
    };
  });
}

/**
 * Lists workspace projects with normalized labels and per-stage card counts.
 * @param {object} db
 * @param {{ includeArchived?: boolean }} [options]
 */
export async function listProjects(db, options = {}) {
  const includeArchived = options.includeArchived !== false;

  const whereSql = includeArchived ? '' : 'WHERE pr.archived_at IS NULL';

  const [{ results: projectRows }, { results: labelRows }] = await Promise.all([
    db
      .prepare(
        `SELECT
          pr.*,
          pe.display_name AS created_by_name,
          SUM(CASE WHEN t.status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
          SUM(CASE WHEN t.status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_count,
          SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS done_count
        FROM projects pr
        LEFT JOIN people pe ON pe.id = pr.created_by
        LEFT JOIN tasks t ON t.project_id = pr.id
        ${whereSql}
        GROUP BY pr.id
        ORDER BY
          CASE WHEN pr.archived_at IS NULL THEN 0 ELSE 1 END ASC,
          CASE pr.area
            WHEN 'Websites' THEN 0
            WHEN 'Marketing' THEN 1
            ELSE 2
          END ASC,
          pr.title COLLATE NOCASE ASC`
      )
      .all(),
    db
      .prepare(
        `SELECT project_id, label
         FROM project_labels
         ORDER BY label COLLATE NOCASE ASC`
      )
      .all(),
  ]);

  const projects = hydrateProjects(projectRows, labelRows);

  // Collect distinct active labels across non-archived projects for the Board label filter
  const availableLabelsSet = new Set();
  for (const prj of projects) {
    if (!prj.isArchived) {
      for (const lbl of prj.labels) {
        availableLabelsSet.add(lbl);
      }
    }
  }

  return {
    projects,
    availableLabels: Array.from(availableLabelsSet).sort((a, b) => a.localeCompare(b)),
  };
}

/**
 * Fetches a single hydrated project by ID.
 * @param {object} db
 * @param {string} projectId
 */
export async function getProjectById(db, projectId) {
  const [projectRow, { results: labelRows }] = await Promise.all([
    db
      .prepare(
        `SELECT
          pr.*,
          pe.display_name AS created_by_name,
          SUM(CASE WHEN t.status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
          SUM(CASE WHEN t.status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_count,
          SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS done_count
        FROM projects pr
        LEFT JOIN people pe ON pe.id = pr.created_by
        LEFT JOIN tasks t ON t.project_id = pr.id
        WHERE pr.id = ?
        GROUP BY pr.id
        LIMIT 1`
      )
      .bind(projectId)
      .first(),
    db
      .prepare(
        `SELECT project_id, label
         FROM project_labels
         WHERE project_id = ?
         ORDER BY label COLLATE NOCASE ASC`
      )
      .bind(projectId)
      .all(),
  ]);

  if (!projectRow) return null;
  return hydrateProjects([projectRow], labelRows)[0];
}

/**
 * Creates a new project and inserts its normalized `project_labels` rows atomically.
 * @param {object} db
 * @param {{ title: string, area: string, description: string, labels: string[] }} payload
 * @param {string} actorId
 */
export async function createProject(db, payload, actorId) {
  const id = generateId('prj');
  const now = utcNowIso();

  const statements = [
    db
      .prepare(
        `INSERT INTO projects (
          id, title, area, description, created_by, created_at, updated_at, archived_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`
      )
      .bind(id, payload.title, payload.area, payload.description, actorId, now, now),
  ];

  for (const label of payload.labels) {
    statements.push(
      db
        .prepare(
          'INSERT INTO project_labels (project_id, label, created_at) VALUES (?, ?, ?)'
        )
        .bind(id, label, now)
    );
  }

  await runAtomicBatch(db, statements);
  return getProjectById(db, id);
}

/**
 * Updates a project's metadata, normalized labels, or archive/restore state.
 * Enforces read-only protection on archived projects unless restoring (`archived: false`).
 * @param {object} db
 * @param {string} projectId
 * @param {{
 *   title?: string,
 *   area?: string,
 *   description?: string,
 *   labels?: string[],
 *   archived?: boolean
 * }} patch
 */
export async function updateProject(db, projectId, patch, actorId) {
  const existing = await db
    .prepare('SELECT * FROM projects WHERE id = ? LIMIT 1')
    .bind(projectId)
    .first();

  if (!existing) {
    throw Errors.notFound('Project');
  }

  const isCurrentlyArchived = existing.archived_at !== null;
  const isRestoring = patch.archived === false;

  if (isCurrentlyArchived && !isRestoring) {
    // Allow idempotent archive call or reject metadata edits while archived
    const touchesMetadata =
      patch.title !== undefined ||
      patch.area !== undefined ||
      patch.description !== undefined ||
      patch.labels !== undefined;
    if (touchesMetadata) {
      throw Errors.projectArchived(
        'Archived projects are read-only. Restore the project before editing its details or labels.'
      );
    }
  }

  const now = new Date(Math.max(Date.now(), Date.parse(existing.updated_at) + 1)).toISOString();
  const nextTitle = patch.title !== undefined ? patch.title : existing.title;
  const nextArea = patch.area !== undefined ? patch.area : existing.area;
  const nextDescription =
    patch.description !== undefined ? patch.description : existing.description;

  let nextArchivedAt = existing.archived_at;
  if (patch.archived === true && !existing.archived_at) {
    nextArchivedAt = now;
  } else if (patch.archived === false) {
    nextArchivedAt = null;
  }

  const statements = [
    db
      .prepare(
        `UPDATE projects
         SET title = ?, area = ?, description = ?, updated_at = ?, archived_at = ?
         WHERE id = ?`
      )
      .bind(nextTitle, nextArea, nextDescription, now, nextArchivedAt, projectId),
  ];

  if (patch.labels !== undefined) {
    statements.push(
      db.prepare('DELETE FROM project_labels WHERE project_id = ?').bind(projectId)
    );
    for (const label of patch.labels) {
      statements.push(
        db
          .prepare(
            'INSERT INTO project_labels (project_id, label, created_at) VALUES (?, ?, ?)'
          )
          .bind(projectId, label, now)
      );
    }
  }

  statements.unshift(db.prepare('INSERT INTO admin_changes (actor, kind, target, expected) VALUES (?, ?, ?, ?)')
    .bind(actorId, 'projects', projectId, patch.expectedUpdatedAt ?? existing.updated_at));
  statements.push(db.prepare('DELETE FROM admin_changes WHERE target = ?').bind(projectId));
  await runAtomicBatch(db, statements);
  return getProjectById(db, projectId);
}
