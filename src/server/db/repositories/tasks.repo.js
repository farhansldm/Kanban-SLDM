/**
 * SLDM Kanban — Tasks & Audit Events Repository (Pure JavaScript)
 *
 * Implements Blueprint Section 2, Section 3 & Section 5 + Production Enhancements:
 * - Deterministic column sorting: `last_stage_change_at DESC, id ASC`
 * - Per-status cursor pagination + exact column counts + workspace triage counts
 * - Idempotent task creation using client-generated ID + payload fingerprint
 *   (retries return existing card; mismatched payload replays reject with 409)
 * - Optimistic concurrency control (`version` integer)
 * - Atomic task update + `task_events` insertion where event rows are guarded by
 *   the successful version bump so a stale save writes NEITHER a change NOR an event
 * - Write-time verification of active actor, active assignee, and unarchived project
 */

import {
  BOARD_VIEWS,
  LIMITS,
  PERSON_STATUS,
  TASK_EVENT_TYPES,
  TASK_STATUS,
  TASK_STATUS_LIST,
  TRIAGE_FILTERS,
} from '../../../shared/constants.js';
import { Errors } from '../../../shared/errors.js';
import {
  decodeBoardCursor,
  encodeBoardCursor,
  generateId,
  runAtomicBatch,
  utcNowIso,
  utcTodayCalendarDate,
} from '../client.js';
import { getProjectById } from './projects.repo.js';

const TASK_SELECT_COLUMNS = `
  t.id,
  t.project_id,
  t.title,
  t.description,
  t.assignee_id,
  t.status,
  t.due_date,
  t.link,
  t.is_blocked,
  t.blocked_reason,
  t.created_by,
  t.created_at,
  t.updated_at,
  t.last_stage_change_at,
  t.completed_at,
  t.version,
  pr.title AS project_title,
  pr.area AS project_area,
  pr.archived_at AS project_archived_at,
  asg.display_name AS assignee_name,
  asg.email AS assignee_email,
  asg.status AS assignee_status,
  crt.display_name AS created_by_name
`;

function computeStageAgeDays(lastStageChangeAt, nowMs = Date.now()) {
  const changedMs = Date.parse(lastStageChangeAt || '');
  if (!Number.isFinite(changedMs)) return 0;
  return Math.max(0, Math.floor((nowMs - changedMs) / 86400000));
}

function mapTaskRow(row, labelsByProject, todayDate, nowMs) {
  const stageAgeDays = computeStageAgeDays(row.last_stage_change_at, nowMs);
  const isDone = row.status === TASK_STATUS.DONE;
  const isOverdue = Boolean(row.due_date && !isDone && row.due_date < todayDate);
  const isStale =
    row.status === TASK_STATUS.IN_PROGRESS &&
    stageAgeDays >= LIMITS.STALE_IN_PROGRESS_DAYS;

  return {
    id: row.id,
    projectId: row.project_id,
    projectTitle: row.project_title,
    projectArea: row.project_area,
    projectArchivedAt: row.project_archived_at || null,
    isProjectArchived: Boolean(row.project_archived_at),
    projectLabels: labelsByProject.get(row.project_id) || [],
    title: row.title,
    description: row.description || '',
    status: row.status,
    assigneeId: row.assignee_id || null,
    assignee: row.assignee_id
      ? {
          id: row.assignee_id,
          displayName: row.assignee_name || 'Unknown User',
          email: row.assignee_email || '',
          status: row.assignee_status || PERSON_STATUS.INACTIVE,
          isInactive: row.assignee_status === PERSON_STATUS.INACTIVE,
        }
      : null,
    dueDate: row.due_date || null,
    link: row.link || null,
    isBlocked: Boolean(row.is_blocked),
    blockedReason: row.blocked_reason || null,
    createdBy: row.created_by,
    createdByName: row.created_by_name || 'Unknown User',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastStageChangeAt: row.last_stage_change_at,
    completedAt: row.completed_at || null,
    version: Number(row.version),
    stageAgeDays,
    isOverdue,
    isStale,
  };
}

async function fetchLabelsMapForProjects(db, projectIds) {
  const map = new Map();
  const uniqueIds = Array.from(new Set(projectIds.filter(Boolean)));
  if (uniqueIds.length === 0) return map;

  const { results } = await db
    .prepare(
      `SELECT project_id, label
       FROM project_labels
       WHERE project_id IN (SELECT value FROM json_each(?))
       ORDER BY label COLLATE NOCASE ASC`
    )
    .bind(JSON.stringify(uniqueIds))
    .all();

  for (const row of results) {
    if (!map.has(row.project_id)) {
      map.set(row.project_id, []);
    }
    map.get(row.project_id).push(row.label);
  }
  return map;
}

/**
 * Fetches chronological task history (`task_events`) for a specific task.
 * Retains actor and old/new assignee references even when accounts are inactive.
 * @param {object} db
 * @param {string} taskId
 */
export async function listTaskEvents(db, taskId) {
  const { results } = await db
    .prepare(
      `SELECT
        e.id,
        e.task_id,
        e.actor_id,
        e.event_type,
        e.old_status,
        e.new_status,
        e.old_assignee_id,
        e.new_assignee_id,
        e.task_version,
        e.created_at,
        act.display_name AS actor_name,
        act.status AS actor_status,
        oa.display_name AS old_assignee_name,
        oa.status AS old_assignee_status,
        na.display_name AS new_assignee_name,
        na.status AS new_assignee_status
      FROM task_events e
      LEFT JOIN people act ON act.id = e.actor_id
      LEFT JOIN people oa ON oa.id = e.old_assignee_id
      LEFT JOIN people na ON na.id = e.new_assignee_id
      WHERE e.task_id = ?
      ORDER BY e.created_at DESC, e.task_version DESC, e.id DESC
      LIMIT 100`
    )
    .bind(taskId)
    .all();

  return results.map((r) => ({
    id: r.id,
    taskId: r.task_id,
    eventType: r.event_type,
    taskVersion: Number(r.task_version),
    createdAt: r.created_at,
    actor: {
      id: r.actor_id,
      displayName: r.actor_name || 'Unknown User',
      isInactive: r.actor_status === PERSON_STATUS.INACTIVE,
    },
    oldStatus: r.old_status || null,
    newStatus: r.new_status || null,
    oldAssignee: r.old_assignee_id
      ? {
          id: r.old_assignee_id,
          displayName: r.old_assignee_name || 'Unknown User',
          isInactive: r.old_assignee_status === PERSON_STATUS.INACTIVE,
        }
      : null,
    newAssignee: r.new_assignee_id
      ? {
          id: r.new_assignee_id,
          displayName: r.new_assignee_name || 'Unknown User',
          isInactive: r.new_assignee_status === PERSON_STATUS.INACTIVE,
        }
      : null,
  }));
}

/**
 * Fetches a single full task detail record including its `events` timeline.
 * @param {object} db
 * @param {string} taskId
 */
export async function getTaskDetail(db, taskId) {
  const row = await db
    .prepare(
      `SELECT ${TASK_SELECT_COLUMNS}
       FROM tasks t
       INNER JOIN projects pr ON pr.id = t.project_id
       LEFT JOIN people asg ON asg.id = t.assignee_id
       LEFT JOIN people crt ON crt.id = t.created_by
       WHERE t.id = ?
       LIMIT 1`
    )
    .bind(taskId)
    .first();

  if (!row) return null;

  const [labelsMap, events] = await Promise.all([
    fetchLabelsMapForProjects(db, [row.project_id]),
    listTaskEvents(db, taskId),
  ]);

  const todayDate = utcTodayCalendarDate();
  const task = mapTaskRow(row, labelsMap, todayDate, Date.now());
  return {
    ...task,
    events,
  };
}

/**
 * Builds SQL WHERE predicates shared across the 3 board status columns.
 */
function buildBoardFilterClause(filters, actorId, todayDate, staleCutoffIso) {
  const clauses = [];
  const params = [];

  // Archived projects are excluded from general views, EXCEPT when explicitly
  // opening a specific project (archived projects open read-only!) or includeArchived=true.
  if (filters.projectId) {
    clauses.push('t.project_id = ?');
    params.push(filters.projectId);
  } else if (!filters.includeArchived) {
    clauses.push('pr.archived_at IS NULL');
  }

  if (filters.view === BOARD_VIEWS.MINE) {
    clauses.push('t.assignee_id = ?');
    params.push(actorId);
  } else if (filters.assigneeId === 'unassigned') {
    clauses.push('t.assignee_id IS NULL');
  } else if (filters.assigneeId) {
    clauses.push('t.assignee_id = ?');
    params.push(filters.assigneeId);
  }

  if (filters.area) {
    clauses.push('pr.area = ?');
    params.push(filters.area);
  }

  if (filters.label) {
    clauses.push(
      `EXISTS (
        SELECT 1 FROM project_labels pl
        WHERE pl.project_id = pr.id
          AND pl.label = ? COLLATE NOCASE
      )`
    );
    params.push(filters.label);
  }

  if (filters.search) {
    const pattern = '%' + filters.search.replace(/[!%_]/g, '!$&') + '%';
    clauses.push("(t.title LIKE ? ESCAPE '!' OR t.description LIKE ? ESCAPE '!' OR pr.title LIKE ? ESCAPE '!')");
    params.push(pattern, pattern, pattern);
  }

  if (filters.triage === TRIAGE_FILTERS.UNASSIGNED) {
    clauses.push("t.assignee_id IS NULL AND t.status = 'pending'");
  } else if (filters.triage === TRIAGE_FILTERS.STALE) {
    clauses.push("t.status = 'in_progress' AND t.last_stage_change_at <= ?");
    params.push(staleCutoffIso);
  } else if (filters.triage === TRIAGE_FILTERS.OVERDUE) {
    clauses.push("t.due_date IS NOT NULL AND t.due_date < ? AND t.status != 'done'");
    params.push(todayDate);
  } else if (filters.triage === TRIAGE_FILTERS.BLOCKED) {
    clauses.push("t.is_blocked = 1 AND t.status != 'done'");
  }

  return { clauses, params };
}

/**
 * Queries all 3 Kanban columns (`pending`, `in_progress`, `done`) with independent
 * keyset cursor pagination, total column counts, and workspace pilot triage indicators.
 *
 * @param {object} db
 * @param {ReturnType<import('../../../shared/validators.js').validateBoardQuery>} filters
 * @param {string} actorId
 */
export async function listBoardTasks(db, filters, actorId) {
  const nowMs = Date.now();
  const todayDate = utcTodayCalendarDate();
  const staleCutoffIso = new Date(
    nowMs - LIMITS.STALE_IN_PROGRESS_DAYS * 86400000
  ).toISOString();

  // If filtering by a specific projectId, verify the project exists and expose read-only status
  let activeProject = null;
  if (filters.projectId && !filters.column) {
    activeProject = await getProjectById(db, filters.projectId);
    if (!activeProject) {
      throw Errors.notFound('Project');
    }
  }

  const baseFilter = buildBoardFilterClause(filters, actorId, todayDate, staleCutoffIso);

  const statuses = filters.column ? [filters.column] : TASK_STATUS_LIST;
  const queries = [];
  const columns = {};
  const allFetchedRows = [];

  for (const status of statuses) {
    const statusClauses = [...baseFilter.clauses, 't.status = ?'];
    const statusParams = [...baseFilter.params, status];

    if (status === TASK_STATUS.DONE && filters.doneWindowDays) {
      const doneCutoffIso = new Date(
        nowMs - filters.doneWindowDays * 86400000
      ).toISOString();
      statusClauses.push('t.completed_at >= ?');
      statusParams.push(doneCutoffIso);
    }

    const listClauses = [...statusClauses];
    const listParams = [...statusParams];

    const cursorObj = decodeBoardCursor(filters.cursors[status]);
    if (cursorObj) {
      listClauses.push(
        '(t.last_stage_change_at < ? OR (t.last_stage_change_at = ? AND t.id > ?))'
      );
      listParams.push(cursorObj.lastStageChangeAt, cursorObj.lastStageChangeAt, cursorObj.id);
    }

    const listWhere = `WHERE ${listClauses.join(' AND ')}`;
    const pageLimitPlusOne = filters.limit + 1;

    queries.push(db
      .prepare(
        `SELECT ${TASK_SELECT_COLUMNS}
         FROM tasks t
         INNER JOIN projects pr ON pr.id = t.project_id
         LEFT JOIN people asg ON asg.id = t.assignee_id
         LEFT JOIN people crt ON crt.id = t.created_by
         ${listWhere}
         ORDER BY t.last_stage_change_at DESC, t.id ASC
         LIMIT ?`
      )
      .bind(...listParams, pageLimitPlusOne));
  }

  const countClauses = [...baseFilter.clauses];
  const countParams = [...baseFilter.params];
  if (filters.doneWindowDays) {
    countClauses.push("(t.status != 'done' OR t.completed_at >= ?)");
    countParams.push(new Date(nowMs - filters.doneWindowDays * 86400000).toISOString());
  }
  if (filters.column) {
    countClauses.push('t.status = ?');
    countParams.push(filters.column);
  }
  const countWhere = countClauses.length ? 'WHERE ' + countClauses.join(' AND ') : '';
  queries.push(db.prepare(`SELECT t.status, COUNT(*) AS total FROM tasks t
    INNER JOIN projects pr ON pr.id = t.project_id
    ${countWhere} GROUP BY t.status`).bind(...countParams));

  const pages = await db.batch(queries);
  const counts = new Map(pages.pop().results.map(row => [row.status, Number(row.total)]));
  for (const [index, status] of statuses.entries()) {
    const { results } = pages[index];
    const totalCount = counts.get(status) || 0;
    const hasMore = results.length > filters.limit;
    const pageRows = hasMore ? results.slice(0, filters.limit) : results;
    allFetchedRows.push(...pageRows);

    const lastRow = pageRows.length > 0 ? pageRows[pageRows.length - 1] : null;
    const nextCursor =
      hasMore && lastRow
        ? encodeBoardCursor({
            lastStageChangeAt: lastRow.last_stage_change_at,
            id: lastRow.id,
          })
        : null;

    columns[status] = {
      rawRows: pageRows,
      totalCount,
      hasMore,
      nextCursor,
    };
  }

  // Hydrate project labels in a single batch query across all visible cards
  const labelsMap = await fetchLabelsMapForProjects(
    db,
    allFetchedRows.map((r) => r.project_id)
  );

  const formattedColumns = {};
  let totalMatchingCards = 0;

  for (const status of statuses) {
    const col = columns[status];
    totalMatchingCards += col.totalCount;
    formattedColumns[status] = {
      status,
      totalCount: col.totalCount,
      hasMore: col.hasMore,
      nextCursor: col.nextCursor,
      items: col.rawRows.map((row) => mapTaskRow(row, labelsMap, todayDate, nowMs)),
    };
  }

  if (filters.column) return { columns: formattedColumns };

  // Compute quick triage counts scoped to the current view/project/area (ignoring active triage chip)
  const triageScope = buildBoardFilterClause(
    { ...filters, triage: null },
    actorId,
    todayDate,
    staleCutoffIso
  );
  const triageWhere =
    triageScope.clauses.length > 0 ? `WHERE ${triageScope.clauses.join(' AND ')}` : '';

  const triageRow = await db
    .prepare(
      `SELECT
        SUM(CASE WHEN t.assignee_id IS NULL AND t.status = 'pending' THEN 1 ELSE 0 END) AS unassigned_count,
        SUM(CASE WHEN t.status = 'in_progress' AND t.last_stage_change_at <= ? THEN 1 ELSE 0 END) AS stale_count,
        SUM(CASE WHEN t.due_date IS NOT NULL AND t.due_date < ? AND t.status != 'done' THEN 1 ELSE 0 END) AS overdue_count,
        SUM(CASE WHEN t.is_blocked = 1 AND t.status != 'done' THEN 1 ELSE 0 END) AS blocked_count
       FROM tasks t
       INNER JOIN projects pr ON pr.id = t.project_id
       ${triageWhere}`
    )
    .bind(staleCutoffIso, todayDate, ...triageScope.params)
    .first();

  return {
    columns: formattedColumns,
    totalMatchingCards,
    activeProject,
    triageSummary: {
      unassigned: Number((triageRow && triageRow.unassigned_count) || 0),
      stale: Number((triageRow && triageRow.stale_count) || 0),
      overdue: Number((triageRow && triageRow.overdue_count) || 0),
      blocked: Number((triageRow && triageRow.blocked_count) || 0),
    },
  };
}

/**
 * Creates a new task idempotently using the client-generated ID and payload fingerprint.
 * Commits the task row and its initial `created` audit event inside a single atomic batch.
 *
 * @param {object} db
 * @param {ReturnType<import('../../../shared/validators.js').validateTaskCreate>} payload
 * @param {string} actorId
 */
export async function createTask(db, payload, actorId) {
  // 1. Idempotency check: prevent duplicate creates after an interrupted connection
  const existing = await db
    .prepare('SELECT id, created_by, create_fingerprint FROM tasks WHERE id = ? LIMIT 1')
    .bind(payload.id)
    .first();

  if (existing) {
    if (existing.created_by === actorId && existing.create_fingerprint === payload.createFingerprint) {
      const task = await getTaskDetail(db, payload.id);
      return { task, created: false };
    }
    throw Errors.idempotencyMismatch(payload.id);
  }

  // 2. Validate project exists and is not archived
  const project = await db
    .prepare('SELECT id, archived_at FROM projects WHERE id = ? LIMIT 1')
    .bind(payload.projectId)
    .first();

  if (!project) {
    throw Errors.notFound('Project');
  }
  if (project.archived_at !== null) {
    throw Errors.projectArchived('Cannot create tasks in an archived project.');
  }

  // 3. Validate assignee is active when specified
  if (payload.assigneeId) {
    const assignee = await db
      .prepare('SELECT id, status FROM people WHERE id = ? LIMIT 1')
      .bind(payload.assigneeId)
      .first();

    if (!assignee || assignee.status !== PERSON_STATUS.ACTIVE) {
      throw Errors.assigneeInactive();
    }
  }

  const now = utcNowIso();
  const completedAt = payload.status === TASK_STATUS.DONE ? now : null;
  const eventId = generateId('evt');

  const statements = [
    db
      .prepare(
        `INSERT INTO tasks (
          id, project_id, title, description, assignee_id, status,
          due_date, link, is_blocked, blocked_reason, create_fingerprint,
          created_by, created_at, updated_at, last_stage_change_at, completed_at, version
        ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1
          WHERE EXISTS (SELECT 1 FROM people WHERE id = ? AND status = 'active')
          ON CONFLICT(id) DO NOTHING`
      )
      .bind(
        payload.id,
        payload.projectId,
        payload.title,
        payload.description,
        payload.assigneeId,
        payload.status,
        payload.dueDate,
        payload.link,
        payload.isBlocked ? 1 : 0,
        payload.blockedReason,
        payload.createFingerprint,
        actorId,
        now,
        now,
        now,
        completedAt,
        actorId
      ),
    db
      .prepare(
        `INSERT INTO task_events (
          id, task_id, actor_id, event_type,
          old_status, new_status, old_assignee_id, new_assignee_id,
          task_version, created_at
        ) SELECT ?, ?, ?, ?, NULL, ?, NULL, ?, 1, ? WHERE changes() = 1`
      )
      .bind(
        eventId,
        payload.id,
        actorId,
        TASK_EVENT_TYPES.CREATED,
        payload.status,
        payload.assigneeId,
        now
      ),
  ];

  const [insert] = await runAtomicBatch(db, statements);
  if (!insert.meta.changes) {
    const winner = await db.prepare('SELECT created_by, create_fingerprint FROM tasks WHERE id = ?')
      .bind(payload.id).first();
    if (!winner) throw Errors.forbidden();
    if (winner.created_by !== actorId || winner.create_fingerprint !== payload.createFingerprint) {
      throw Errors.idempotencyMismatch(payload.id);
    }
    return { task: await getTaskDetail(db, payload.id), created: false };
  }
  const task = await getTaskDetail(db, payload.id);
  return { task, created: true };
}

/**
 * Updates a task with strict optimistic concurrency (`version` integer check),
 * write-time membership & archive checks, and atomic guarded `task_events` logging.
 *
 * Guarantee: If `version` is stale, neither the task row nor any `task_events` row is written,
 * and `409 VERSION_CONFLICT` returns `{ current: TaskDetail }` for non-destructive UI merge.
 *
 * @param {object} db
 * @param {string} taskId
 * @param {ReturnType<import('../../../shared/validators.js').validateTaskUpdate>} patch
 * @param {string} actorId
 */
export async function updateTask(db, taskId, patch, actorId) {
  const current = await db
    .prepare(
      `SELECT t.*, pr.archived_at AS project_archived_at
       FROM tasks t
       INNER JOIN projects pr ON pr.id = t.project_id
       WHERE t.id = ?
       LIMIT 1`
    )
    .bind(taskId)
    .first();

  if (!current) {
    throw Errors.notFound('Task');
  }

  if (current.project_archived_at !== null) {
    throw Errors.projectArchived();
  }

  if (Number(current.version) !== patch.version) {
    const latest = await getTaskDetail(db, taskId);
    throw Errors.versionConflict(latest);
  }

  const nextTitle = patch.title !== undefined ? patch.title : current.title;
  const nextDescription =
    patch.description !== undefined ? patch.description : current.description;
  const nextStatus = patch.status !== undefined ? patch.status : current.status;
  const nextAssigneeId =
    patch.assigneeId !== undefined ? patch.assigneeId : current.assignee_id;
  const nextDueDate = patch.dueDate !== undefined ? patch.dueDate : current.due_date;
  const nextLink = patch.link !== undefined ? patch.link : current.link;

  // Workflow Rule: Moving to or staying in In Progress requires an active assignee
  if (nextStatus === TASK_STATUS.IN_PROGRESS && !nextAssigneeId) {
    throw Errors.assigneeRequired();
  }

  const assigneeChanged = (nextAssigneeId || null) !== (current.assignee_id || null);
  const statusChanged = nextStatus !== current.status;

  if ((assigneeChanged && nextAssigneeId) || nextStatus === TASK_STATUS.IN_PROGRESS) {
    const assignee = await db
      .prepare('SELECT id, status FROM people WHERE id = ? LIMIT 1')
      .bind(nextAssigneeId)
      .first();

    if (!assignee || assignee.status !== PERSON_STATUS.ACTIVE) {
      throw Errors.assigneeInactive();
    }
  }

  // Blocker handling: completing a card clears blockers unless explicitly set
  let nextIsBlocked =
    patch.isBlocked !== undefined ? patch.isBlocked : Boolean(current.is_blocked);
  if (nextStatus === TASK_STATUS.DONE) {
    nextIsBlocked = false;
  }
  let nextBlockedReason =
    patch.blockedReason !== undefined ? patch.blockedReason : current.blocked_reason;
  if (!nextIsBlocked) {
    nextBlockedReason = null;
  }

  // Short-circuit pure no-op saves so version & history stay clean
  const hasAnyChange =
    nextTitle !== current.title ||
    nextDescription !== current.description ||
    statusChanged ||
    assigneeChanged ||
    nextDueDate !== current.due_date ||
    nextLink !== current.link ||
    Boolean(nextIsBlocked) !== Boolean(current.is_blocked) ||
    (nextBlockedReason || null) !== (current.blocked_reason || null);

  if (!hasAnyChange) {
    return getTaskDetail(db, taskId);
  }

  const now = utcNowIso();
  const nextLastStageChangeAt = statusChanged ? now : current.last_stage_change_at;

  // Completion timestamp lifecycle:
  // - Entering Done sets completed_at = now
  // - Reopening to Pending or In Progress clears completed_at = NULL while prior event remains in history
  let nextCompletedAt = current.completed_at;
  if (nextStatus === TASK_STATUS.DONE && current.status !== TASK_STATUS.DONE) {
    nextCompletedAt = now;
  } else if (nextStatus !== TASK_STATUS.DONE) {
    nextCompletedAt = null;
  }

  const nextVersion = Number(current.version) + 1;

  const statements = [
    db
      .prepare(
        `UPDATE tasks
         SET title = ?,
             description = ?,
             assignee_id = ?,
             status = ?,
             due_date = ?,
             link = ?,
             is_blocked = ?,
             blocked_reason = ?,
             updated_at = ?,
             last_stage_change_at = ?,
             completed_at = ?,
             version = ?
         WHERE id = ?
           AND version = ?
           AND EXISTS (SELECT 1 FROM people WHERE id = ? AND status = 'active')
           AND EXISTS (SELECT 1 FROM projects WHERE id = tasks.project_id AND archived_at IS NULL)`
      )
      .bind(
        nextTitle,
        nextDescription,
        nextAssigneeId,
        nextStatus,
        nextDueDate,
        nextLink,
        nextIsBlocked ? 1 : 0,
        nextBlockedReason,
        now,
        nextLastStageChangeAt,
        nextCompletedAt,
        nextVersion,
        taskId,
        patch.version,
        actorId
      ),
  ];

  // Guarded audit event inserts: ONLY insert if Statement 1 bumped `tasks.version` to `nextVersion`
  if (assigneeChanged) {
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
          taskId,
          actorId,
          TASK_EVENT_TYPES.ASSIGNEE_CHANGED,
          current.assignee_id,
          nextAssigneeId,
          nextVersion,
          now
        )
    );
  }

  if (statusChanged) {
    statements.push(
      db
        .prepare(
          `INSERT INTO task_events (
            id, task_id, actor_id, event_type,
            old_status, new_status, old_assignee_id, new_assignee_id,
            task_version, created_at
          )
          SELECT ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?
          WHERE changes() = 1`
        )
        .bind(
          generateId('evt'),
          taskId,
          actorId,
          TASK_EVENT_TYPES.STATUS_CHANGED,
          current.status,
          nextStatus,
          nextVersion,
          now
        )
    );
  }

  const batchResults = await runAtomicBatch(db, statements);
  const updateChanges =
    batchResults[0] && batchResults[0].meta ? Number(batchResults[0].meta.changes || 0) : 0;

  if (updateChanges === 0) {
    // Inspect why the conditional UPDATE affected 0 rows (simultaneous archive, actor deactivation, or concurrent edit)
    const [actorCheck, latestTask] = await Promise.all([
      db.prepare('SELECT email, status FROM people WHERE id = ?').bind(actorId).first(),
      getTaskDetail(db, taskId),
    ]);

    if (!actorCheck || actorCheck.status !== PERSON_STATUS.ACTIVE) {
      throw Errors.inactiveAccount((actorCheck && actorCheck.email) || 'account');
    }
    if (!latestTask) {
      throw Errors.notFound('Task');
    }
    if (latestTask.isProjectArchived) {
      throw Errors.projectArchived();
    }
    throw Errors.versionConflict(latestTask);
  }

  return getTaskDetail(db, taskId);
}
