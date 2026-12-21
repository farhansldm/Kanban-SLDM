/**
 * SLDM Kanban — Shared Domain Constants (Pure JavaScript ES Module)
 * Single source of truth imported by both the Hono API server and React.js UI.
 */

export const WORK_AREAS = Object.freeze(['Websites', 'Marketing', 'Internal']);

export const AREA_LABEL_PRESETS = Object.freeze({
  Websites: Object.freeze(['Shopify', 'React', 'WordPress']),
  Marketing: Object.freeze(['TikTok', 'Facebook', 'Instagram', 'Google Ads']),
  Internal: Object.freeze(['In-house', 'Technical SEO', 'Content SEO', 'Analytics']),
});

export const ALL_PRESET_LABELS = Object.freeze([
  ...AREA_LABEL_PRESETS.Websites,
  ...AREA_LABEL_PRESETS.Marketing,
  ...AREA_LABEL_PRESETS.Internal,
]);

export const TASK_STATUS = Object.freeze({
  PENDING: 'pending',
  IN_PROGRESS: 'in_progress',
  DONE: 'done',
});

export const TASK_STATUS_LIST = Object.freeze([
  TASK_STATUS.PENDING,
  TASK_STATUS.IN_PROGRESS,
  TASK_STATUS.DONE,
]);

export const TASK_STATUS_META = Object.freeze({
  pending: Object.freeze({
    id: 'pending',
    label: 'Pending',
    shortHint: 'Recorded and waiting to start',
    emptyHint: 'No tasks waiting in Pending.',
  }),
  in_progress: Object.freeze({
    id: 'in_progress',
    label: 'In Progress',
    shortHint: 'Assigned teammate has started work',
    emptyHint: 'No active work in In Progress.',
  }),
  done: Object.freeze({
    id: 'done',
    label: 'Done',
    shortHint: 'Delivered or checked',
    emptyHint: 'No completed tasks match this view.',
  }),
});

export const PERSON_ROLES = Object.freeze({
  ADMIN: 'admin',
  MEMBER: 'member',
});

export const PERSON_ROLE_LIST = Object.freeze([
  PERSON_ROLES.ADMIN,
  PERSON_ROLES.MEMBER,
]);

export const PERSON_STATUS = Object.freeze({
  PENDING: 'pending',
  ACTIVE: 'active',
  INACTIVE: 'inactive',
});

export const PERSON_STATUS_LIST = Object.freeze([
  PERSON_STATUS.PENDING,
  PERSON_STATUS.ACTIVE,
  PERSON_STATUS.INACTIVE,
]);

export const TASK_EVENT_TYPES = Object.freeze({
  CREATED: 'created',
  STATUS_CHANGED: 'status_changed',
  ASSIGNEE_CHANGED: 'assignee_changed',
});

export const BOARD_VIEWS = Object.freeze({
  ALL: 'all',
  MINE: 'mine',
});

export const TRIAGE_FILTERS = Object.freeze({
  UNASSIGNED: 'unassigned',
  STALE: 'stale',
  OVERDUE: 'overdue',
  BLOCKED: 'blocked',
});

export const TRIAGE_FILTER_LIST = Object.freeze([
  TRIAGE_FILTERS.UNASSIGNED,
  TRIAGE_FILTERS.STALE,
  TRIAGE_FILTERS.OVERDUE,
  TRIAGE_FILTERS.BLOCKED,
]);

export const OFFBOARD_TASK_ACTIONS = Object.freeze({
  REASSIGN: 'reassign',
  RETURN_TO_PENDING: 'return_to_pending',
});

export const LIMITS = Object.freeze({
  PERSON_NAME_MAX: 120,
  EMAIL_MAX: 254,
  PROJECT_TITLE_MAX: 140,
  PROJECT_DESCRIPTION_MAX: 1000,
  PROJECT_LABEL_MAX_LEN: 50,
  PROJECT_LABELS_MAX_COUNT: 12,
  TASK_TITLE_MAX: 200,
  TASK_DESCRIPTION_MAX: 8000,
  TASK_LINK_MAX: 2048,
  TASK_BLOCKED_REASON_MAX: 280,
  DEFAULT_COLUMN_LIMIT: 25,
  MAX_COLUMN_LIMIT: 100,
  STALE_IN_PROGRESS_DAYS: 5,
});

export const AUTH_CONSTANTS = Object.freeze({
  SESSION_COOKIE_NAME: 'sldm_session',
  CSRF_HEADER_NAME: 'x-csrf-token',
  REQUESTED_WITH_HEADER: 'x-requested-with',
  REQUESTED_WITH_VALUE: 'SLDMKanbanHttpClient',
  GOOGLE_ISSUERS: Object.freeze([
    'https://accounts.google.com',
    'accounts.google.com',
  ]),
});
