/**
 * SLDM Kanban — Isomorphic Runtime Validators & Payload Sanitizers (Pure JS)
 * Zero external schema dependencies; runs identically in Browser, Node, and Workers.
 */

import {
  BOARD_VIEWS,
  LIMITS,
  OFFBOARD_TASK_ACTIONS,
  PERSON_ROLE_LIST,
  PERSON_STATUS_LIST,
  TASK_STATUS,
  TASK_STATUS_LIST,
  TRIAGE_FILTER_LIST,
  WORK_AREAS,
} from './constants.js';
import { Errors } from './errors.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;
const TASK_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const CALENDAR_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Normalizes an email address for unique storage and lookup.
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeEmail(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

/**
 * Validates and returns a normalized work email.
 * @param {unknown} raw
 * @returns {string}
 */
export function validateEmail(raw) {
  const email = normalizeEmail(raw);
  if (!email || email.length > LIMITS.EMAIL_MAX || !EMAIL_REGEX.test(email)) {
    throw Errors.validation('Enter a valid work email address.', {
      email: 'Must be a valid email address.',
    });
  }
  return email;
}

/**
 * Validates a record identifier.
 * @param {unknown} raw
 * @param {string} fieldName
 * @param {boolean} [isTask=false]
 * @returns {string}
 */
export function validateId(raw, fieldName = 'id', isTask = false) {
  if (typeof raw !== 'string') {
    throw Errors.validation(`Missing or invalid ${fieldName}.`, {
      [fieldName]: 'Required identifier.',
    });
  }
  const trimmed = raw.trim();
  const pattern = isTask ? TASK_ID_REGEX : SAFE_ID_REGEX;
  if (!pattern.test(trimmed)) {
    throw Errors.validation(`Invalid ${fieldName} format.`, {
      [fieldName]: isTask
        ? 'Must be 8–64 alphanumeric, hyphen, or underscore characters.'
        : 'Must be 4–64 alphanumeric, hyphen, or underscore characters.',
    });
  }
  return trimmed;
}

/**
 * Strictly validates a timezone-free calendar date string (YYYY-MM-DD),
 * rejecting impossible calendar dates such as 2026-02-30.
 * @param {unknown} raw
 * @returns {string|null}
 */
export function validateCalendarDate(raw) {
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw Errors.validation('Due date must be formatted as YYYY-MM-DD.', {
      dueDate: 'Expected YYYY-MM-DD.',
    });
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const match = CALENDAR_DATE_REGEX.exec(trimmed);
  if (!match) {
    throw Errors.validation('Due date must be formatted as YYYY-MM-DD.', {
      dueDate: 'Expected YYYY-MM-DD.',
    });
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw Errors.validation('Due date is not a valid calendar date.', {
      dueDate: 'Invalid month or day.',
    });
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw Errors.validation('Due date is not a real calendar date.', {
      dueDate: `${trimmed} does not exist on the calendar.`,
    });
  }

  return trimmed;
}

/**
 * Strictly validates external deliverable/reference URLs.
 * Blocks javascript:, data:, file:, vbscript:, and credential-bearing URLs.
 * @param {unknown} raw
 * @returns {string|null}
 */
export function validateSafeHttpUrl(raw) {
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw Errors.validation('Link must be a valid http:// or https:// URL.', {
      link: 'Expected a valid URL string.',
    });
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.length > LIMITS.TASK_LINK_MAX) {
    throw Errors.validation(`Link cannot exceed ${LIMITS.TASK_LINK_MAX} characters.`, {
      link: 'URL is too long.',
    });
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw Errors.validation('Link must be a complete URL starting with https:// or http://.', {
      link: 'Include https:// at the start of the link.',
    });
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw Errors.validation('Only http:// and https:// links are allowed.', {
      link: 'Unsupported URL scheme.',
    });
  }

  if (parsed.username || parsed.password) {
    throw Errors.validation('Links must not contain embedded credentials.', {
      link: 'Remove username/password from URL.',
    });
  }

  return parsed.toString();
}

/**
 * Deduplicates and validates project platform/channel labels.
 * @param {unknown} rawLabels
 * @returns {string[]}
 */
export function normalizeProjectLabels(rawLabels) {
  if (rawLabels === undefined || rawLabels === null) {
    return [];
  }
  if (!Array.isArray(rawLabels)) {
    throw Errors.validation('Project labels must be provided as an array.', {
      labels: 'Expected an array of label strings.',
    });
  }

  const seenLower = new Set();
  const normalized = [];

  for (const item of rawLabels) {
    if (typeof item !== 'string') {
      throw Errors.validation('Each project label must be a string.', {
        labels: 'Invalid label item.',
      });
    }
    const clean = item.trim().replace(/\s+/g, ' ');
    if (!clean) continue;

    if (clean.length > LIMITS.PROJECT_LABEL_MAX_LEN) {
      throw Errors.validation(
        `Label "${clean.slice(0, 20)}..." exceeds ${LIMITS.PROJECT_LABEL_MAX_LEN} characters.`,
        { labels: `Max ${LIMITS.PROJECT_LABEL_MAX_LEN} characters per label.` }
      );
    }

    const key = clean.toLowerCase();
    if (!seenLower.has(key)) {
      seenLower.add(key);
      normalized.push(clean);
    }
  }

  if (normalized.length > LIMITS.PROJECT_LABELS_MAX_COUNT) {
    throw Errors.validation(
      `A project can have at most ${LIMITS.PROJECT_LABELS_MAX_COUNT} labels.`,
      { labels: `Select up to ${LIMITS.PROJECT_LABELS_MAX_COUNT} labels.` }
    );
  }

  return normalized;
}

/**
 * Validates payload for inviting/adding a staff member (POST /api/people).
 * @param {unknown} body
 */
export function validatePersonInvite(body) {
  if (!body || typeof body !== 'object') {
    throw Errors.validation('Invalid person payload.');
  }

  const email = validateEmail(body.email);
  const rawName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  const fallbackName = email.split('@')[0].replace(/[._-]+/g, ' ');
  const displayName = (rawName || fallbackName).replace(/\s+/g, ' ').trim();

  if (!displayName || displayName.length > LIMITS.PERSON_NAME_MAX) {
    throw Errors.validation(
      `Display name must be between 1 and ${LIMITS.PERSON_NAME_MAX} characters.`,
      { displayName: 'Enter a valid name.' }
    );
  }

  const role = body.role === undefined ? 'member' : body.role;
  if (!PERSON_ROLE_LIST.includes(role)) {
    throw Errors.validation('Role must be either "admin" or "member".', {
      role: 'Allowed values: admin, member.',
    });
  }

  return { email, displayName, role };
}

/**
 * Validates payload for updating a person's role, display name, or active status
 * including guided offboarding options for open tasks (PATCH /api/people/:id).
 * @param {unknown} body
 */
export function validatePersonUpdate(body) {
  if (!body || typeof body !== 'object') {
    throw Errors.validation('Invalid person update payload.');
  }

  const patch = {};

  if (body.displayName !== undefined) {
    if (typeof body.displayName !== 'string') {
      throw Errors.validation('Display name must be a string.', { displayName: 'Invalid string.' });
    }
    const clean = body.displayName.trim().replace(/\s+/g, ' ');
    if (!clean || clean.length > LIMITS.PERSON_NAME_MAX) {
      throw Errors.validation(
        `Display name must be 1–${LIMITS.PERSON_NAME_MAX} characters.`,
        { displayName: 'Required.' }
      );
    }
    patch.displayName = clean;
  }

  if (body.role !== undefined) {
    if (!PERSON_ROLE_LIST.includes(body.role)) {
      throw Errors.validation('Role must be "admin" or "member".', { role: 'Invalid role.' });
    }
    patch.role = body.role;
  }

  if (body.status !== undefined) {
    if (!PERSON_STATUS_LIST.includes(body.status) || body.status === 'pending') {
      throw Errors.validation('Status update must be "active" or "inactive".', {
        status: 'Allowed status updates: active, inactive.',
      });
    }
    patch.status = body.status;
  }

  if (body.openTaskAction !== undefined && body.openTaskAction !== null) {
    const validActions = Object.values(OFFBOARD_TASK_ACTIONS);
    if (!validActions.includes(body.openTaskAction)) {
      throw Errors.validation('openTaskAction must be "reassign" or "return_to_pending".', {
        openTaskAction: 'Invalid offboarding action.',
      });
    }
    patch.openTaskAction = body.openTaskAction;

    if (body.openTaskAction === OFFBOARD_TASK_ACTIONS.REASSIGN) {
      patch.reassignToId = validateId(body.reassignToId, 'reassignToId');
    }
  }

  if (Object.keys(patch).length === 0) {
    throw Errors.validation('Provide at least one field to update.');
  }

  return patch;
}

/**
 * Validates payload for creating a project (POST /api/projects).
 * @param {unknown} body
 */
export function validateProjectCreate(body) {
  if (!body || typeof body !== 'object') {
    throw Errors.validation('Invalid project payload.');
  }

  const title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ') : '';
  if (!title || title.length > LIMITS.PROJECT_TITLE_MAX) {
    throw Errors.validation(
      `Project title is required (max ${LIMITS.PROJECT_TITLE_MAX} characters).`,
      { title: 'Enter a project title.' }
    );
  }

  if (!WORK_AREAS.includes(body.area)) {
    throw Errors.validation('Work area must be Websites, Marketing, or Internal.', {
      area: 'Choose Websites, Marketing, or Internal.',
    });
  }

  const description =
    typeof body.description === 'string' ? body.description.trim() : '';
  if (description.length > LIMITS.PROJECT_DESCRIPTION_MAX) {
    throw Errors.validation(
      `Description cannot exceed ${LIMITS.PROJECT_DESCRIPTION_MAX} characters.`,
      { description: 'Description is too long.' }
    );
  }

  const labels = normalizeProjectLabels(body.labels);

  return {
    title,
    area: body.area,
    description,
    labels,
  };
}

/**
 * Validates payload for editing, archiving, or restoring a project (PATCH /api/projects/:id).
 * @param {unknown} body
 */
export function validateProjectUpdate(body) {
  if (!body || typeof body !== 'object') {
    throw Errors.validation('Invalid project update payload.');
  }

  const patch = {};

  if (body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ') : '';
    if (!title || title.length > LIMITS.PROJECT_TITLE_MAX) {
      throw Errors.validation(
        `Project title must be 1–${LIMITS.PROJECT_TITLE_MAX} characters.`,
        { title: 'Enter a valid title.' }
      );
    }
    patch.title = title;
  }

  if (body.area !== undefined) {
    if (!WORK_AREAS.includes(body.area)) {
      throw Errors.validation('Work area must be Websites, Marketing, or Internal.', {
        area: 'Invalid work area.',
      });
    }
    patch.area = body.area;
  }

  if (body.description !== undefined) {
    if (typeof body.description !== 'string' || body.description.length > LIMITS.PROJECT_DESCRIPTION_MAX) {
      throw Errors.validation(
        `Description cannot exceed ${LIMITS.PROJECT_DESCRIPTION_MAX} characters.`,
        { description: 'Description is too long.' }
      );
    }
    patch.description = body.description.trim();
  }

  if (body.labels !== undefined) {
    patch.labels = normalizeProjectLabels(body.labels);
  }

  if (body.archived !== undefined) {
    if (typeof body.archived !== 'boolean') {
      throw Errors.validation('archived must be a boolean (true or false).', {
        archived: 'Expected boolean.',
      });
    }
    patch.archived = body.archived;
  }

  if (Object.keys(patch).length === 0) {
    throw Errors.validation('Provide at least one project field to update.');
  }

  return patch;
}

/**
 * Produces a deterministic canonical string fingerprint for idempotent task create checks.
 * Retrying a failed network request with the exact same client UUID + payload returns 200/201,
 * while reusing a client UUID with altered fields is rejected with 409 IDEMPOTENCY_MISMATCH.
 * @param {object} normalizedTask
 * @returns {string}
 */
export function computeTaskCreateFingerprint(normalizedTask) {
  const canonical = JSON.stringify({
    projectId: normalizedTask.projectId,
    title: normalizedTask.title,
    description: normalizedTask.description,
    status: normalizedTask.status,
    assigneeId: normalizedTask.assigneeId,
    dueDate: normalizedTask.dueDate,
    link: normalizedTask.link,
    isBlocked: normalizedTask.isBlocked,
    blockedReason: normalizedTask.blockedReason,
  });

  // Deterministic FNV-1a 64-bit style hex pair (fast, synchronous, runtime-agnostic)
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i += 1) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `fp_${part1}${part2}_${canonical.length}`;
}

/**
 * Validates payload for idempotent task creation (POST /api/tasks).
 * @param {unknown} body
 */
export function validateTaskCreate(body) {
  if (!body || typeof body !== 'object') {
    throw Errors.validation('Invalid task creation payload.');
  }

  const id = validateId(body.id, 'id', true);
  const projectId = validateId(body.projectId, 'projectId');

  const title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ') : '';
  if (!title || title.length > LIMITS.TASK_TITLE_MAX) {
    throw Errors.validation(
      `Task title is required (max ${LIMITS.TASK_TITLE_MAX} characters).`,
      { title: 'Enter a concise task title.' }
    );
  }

  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (description.length > LIMITS.TASK_DESCRIPTION_MAX) {
    throw Errors.validation(
      `Description cannot exceed ${LIMITS.TASK_DESCRIPTION_MAX} characters.`,
      { description: 'Description is too long.' }
    );
  }

  const status = body.status === undefined ? TASK_STATUS.PENDING : body.status;
  if (!TASK_STATUS_LIST.includes(status)) {
    throw Errors.validation('Status must be pending, in_progress, or done.', {
      status: 'Invalid task status.',
    });
  }

  const assigneeId =
    body.assigneeId === null || body.assigneeId === undefined || body.assigneeId === ''
      ? null
      : validateId(body.assigneeId, 'assigneeId');

  if (status === TASK_STATUS.IN_PROGRESS && !assigneeId) {
    throw Errors.assigneeRequired();
  }

  const dueDate = validateCalendarDate(body.dueDate);
  const link = validateSafeHttpUrl(body.link);

  if (body.isBlocked !== undefined && typeof body.isBlocked !== 'boolean') {
    throw Errors.validation('Blocked must be a boolean.');
  }
  const isBlocked = status !== TASK_STATUS.DONE && Boolean(body.isBlocked);
  const rawBlockedReason =
    typeof body.blockedReason === 'string' ? body.blockedReason.trim() : '';
  if (rawBlockedReason.length > LIMITS.TASK_BLOCKED_REASON_MAX) {
    throw Errors.validation(
      `Blocker note cannot exceed ${LIMITS.TASK_BLOCKED_REASON_MAX} characters.`,
      { blockedReason: 'Keep blocker summary brief.' }
    );
  }
  const blockedReason = isBlocked && rawBlockedReason ? rawBlockedReason : null;

  const normalized = {
    id,
    projectId,
    title,
    description,
    status,
    assigneeId,
    dueDate,
    link,
    isBlocked,
    blockedReason,
  };

  return {
    ...normalized,
    createFingerprint: computeTaskCreateFingerprint(normalized),
  };
}

/**
 * Validates payload for versioned task updates & status moves (PATCH /api/tasks/:id).
 * Requires `version` integer for optimistic concurrency control.
 * @param {unknown} body
 */
export function validateTaskUpdate(body) {
  if (!body || typeof body !== 'object') {
    throw Errors.validation('Invalid task update payload.');
  }

  if (
    typeof body.version !== 'number' ||
    !Number.isInteger(body.version) ||
    body.version < 1
  ) {
    throw Errors.validation('Current task version integer is required for updates.', {
      version: 'Expected positive integer version.',
    });
  }

  const patch = { version: body.version };
  let fieldCount = 0;

  if (body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ') : '';
    if (!title || title.length > LIMITS.TASK_TITLE_MAX) {
      throw Errors.validation(
        `Task title must be 1–${LIMITS.TASK_TITLE_MAX} characters.`,
        { title: 'Task title is required.' }
      );
    }
    patch.title = title;
    fieldCount += 1;
  }

  if (body.description !== undefined) {
    if (typeof body.description !== 'string' || body.description.length > LIMITS.TASK_DESCRIPTION_MAX) {
      throw Errors.validation(
        `Description cannot exceed ${LIMITS.TASK_DESCRIPTION_MAX} characters.`,
        { description: 'Description is too long.' }
      );
    }
    patch.description = body.description.trim();
    fieldCount += 1;
  }

  if (body.status !== undefined) {
    if (!TASK_STATUS_LIST.includes(body.status)) {
      throw Errors.validation('Status must be pending, in_progress, or done.', {
        status: 'Invalid status.',
      });
    }
    patch.status = body.status;
    fieldCount += 1;
  }

  if (body.assigneeId !== undefined) {
    patch.assigneeId =
      body.assigneeId === null || body.assigneeId === ''
        ? null
        : validateId(body.assigneeId, 'assigneeId');
    fieldCount += 1;
  }

  if (body.dueDate !== undefined) {
    patch.dueDate = validateCalendarDate(body.dueDate);
    fieldCount += 1;
  }

  if (body.link !== undefined) {
    patch.link = validateSafeHttpUrl(body.link);
    fieldCount += 1;
  }

  if (body.isBlocked !== undefined) {
    if (typeof body.isBlocked !== 'boolean') {
      throw Errors.validation('isBlocked must be a boolean.', { isBlocked: 'Expected boolean.' });
    }
    patch.isBlocked = body.isBlocked;
    fieldCount += 1;
  }

  if (body.blockedReason !== undefined) {
    const reason =
      typeof body.blockedReason === 'string' ? body.blockedReason.trim() : '';
    if (reason.length > LIMITS.TASK_BLOCKED_REASON_MAX) {
      throw Errors.validation(
        `Blocker note cannot exceed ${LIMITS.TASK_BLOCKED_REASON_MAX} characters.`,
        { blockedReason: 'Blocker note is too long.' }
      );
    }
    patch.blockedReason = reason || null;
    fieldCount += 1;
  }

  if (fieldCount === 0) {
    throw Errors.validation('Provide at least one task field to update.');
  }

  return patch;
}

/**
 * Validates and normalizes board filter & per-column cursor pagination query parameters
 * (GET /api/tasks).
 * @param {Record<string, string | undefined>} query
 */
export function validateBoardQuery(query = {}) {
  const view = query.view === BOARD_VIEWS.MINE ? BOARD_VIEWS.MINE : BOARD_VIEWS.ALL;

  let area = null;
  if (query.area) {
    if (!WORK_AREAS.includes(query.area)) {
      throw Errors.validation('Invalid work area filter.', { area: 'Unknown work area.' });
    }
    area = query.area;
  }

  const projectId = query.projectId ? validateId(query.projectId, 'projectId') : null;

  let assigneeId = null;
  if (query.assigneeId) {
    assigneeId =
      query.assigneeId === 'unassigned'
        ? 'unassigned'
        : validateId(query.assigneeId, 'assigneeId');
  }

  const label =
    typeof query.label === 'string' && query.label.trim()
      ? query.label.trim().slice(0, LIMITS.PROJECT_LABEL_MAX_LEN)
      : null;

  const search =
    typeof query.q === 'string' && query.q.trim()
      ? query.q.trim().slice(0, 120)
      : null;

  let triage = null;
  if (query.triage) {
    if (!TRIAGE_FILTER_LIST.includes(query.triage)) {
      throw Errors.validation('Invalid triage filter.', { triage: 'Unknown triage filter.' });
    }
    triage = query.triage;
  }

  let limit = LIMITS.DEFAULT_COLUMN_LIMIT;
  if (query.limit !== undefined && query.limit !== '') {
    const parsedLimit = Number(query.limit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > LIMITS.MAX_COLUMN_LIMIT) {
      throw Errors.validation(`limit must be an integer between 1 and ${LIMITS.MAX_COLUMN_LIMIT}.`, {
        limit: 'Out of range.',
      });
    }
    limit = parsedLimit;
  }

  let doneWindowDays = null;
  if (query.doneWindowDays !== undefined && query.doneWindowDays !== '' && query.doneWindowDays !== 'all') {
    const parsedDays = Number(query.doneWindowDays);
    if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 3650) {
      throw Errors.validation('doneWindowDays must be between 1 and 3650, or "all".', {
        doneWindowDays: 'Invalid day window.',
      });
    }
    doneWindowDays = parsedDays;
  }

  if (query.column && !TASK_STATUS_LIST.includes(query.column)) {
    throw Errors.validation('Invalid board column.');
  }
  const includeArchived = query.includeArchived === 'true' || query.includeArchived === '1';

  return {
    view,
    area,
    projectId,
    label,
    assigneeId,
    search,
    triage,
    limit,
    doneWindowDays,
    includeArchived,
    column: query.column || null,
    cursors: {
      pending: typeof query.cursorPending === 'string' && query.cursorPending ? query.cursorPending : null,
      in_progress: typeof query.cursorInProgress === 'string' && query.cursorInProgress ? query.cursorInProgress : null,
      done: typeof query.cursorDone === 'string' && query.cursorDone ? query.cursorDone : null,
    },
  };
}
