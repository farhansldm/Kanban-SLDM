/**
 * SLDM Kanban — Calendar Date, Stage Age & Client Task ID Utilities
 *
 * Blueprint Section 5 rule:
 * "Treat due dates as calendar dates and store event timestamps in UTC."
 */

const SHORT_DATE_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

const FULL_DATE_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

const TIMESTAMP_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/**
 * Generates a unique client-side task ID (`tsk_<24 hex chars>`) prior to form submit
 * so network retries reuse the exact same ID for server-side idempotency.
 * @returns {string}
 */
export function createClientTaskId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tsk_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
  }
  const randomHex = Array.from({ length: 24 }, () =>
    Math.floor(Math.random() * 16).toString(16)
  ).join('');
  return `tsk_${randomHex}`;
}

/**
 * Returns today's calendar date in YYYY-MM-DD (UTC-aligned with server checks).
 * @returns {string}
 */
export function getTodayCalendarDate() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Formats a timezone-free calendar date (`YYYY-MM-DD`) without local timezone day-shift bugs.
 * @param {string|null|undefined} dueDate
 * @returns {string}
 */
export function formatCalendarDate(dueDate) {
  if (!dueDate || typeof dueDate !== 'string') return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDate.trim());
  if (!match) return dueDate;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month, day));

  const currentYear = new Date().getUTCFullYear();
  return year === currentYear
    ? SHORT_DATE_FMT.format(utcDate)
    : FULL_DATE_FMT.format(utcDate);
}

/**
 * Evaluates due-date urgency (`overdue`, `today`, `soon`, `upcoming`, or `completed`).
 * @param {string|null|undefined} dueDate
 * @param {string} status
 */
export function describeDueDateState(dueDate, status) {
  if (!dueDate) return null;
  const formatted = formatCalendarDate(dueDate);
  if (status === 'done') {
    return { kind: 'completed', label: formatted };
  }

  const today = getTodayCalendarDate();
  if (dueDate < today) {
    return { kind: 'overdue', label: `Overdue · ${formatted}` };
  }
  if (dueDate === today) {
    return { kind: 'today', label: `Due today · ${formatted}` };
  }

  const dueMs = Date.parse(`${dueDate}T00:00:00Z`);
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const diffDays = Math.round((dueMs - todayMs) / 86400000);
  if (diffDays <= 2) {
    return { kind: 'soon', label: `Due ${formatted}` };
  }
  return { kind: 'upcoming', label: formatted };
}

/**
 * Formats an ISO-8601 UTC timestamp for display in event logs and completion metadata.
 * @param {string|null|undefined} isoString
 * @returns {string}
 */
export function formatTimestamp(isoString) {
  if (!isoString) return '';
  const ms = Date.parse(isoString);
  if (!Number.isFinite(ms)) return isoString;
  return TIMESTAMP_FMT.format(new Date(ms));
}

/**
 * Formats a compact relative time or stage age string (e.g. "Just now", "3h ago", "6d in stage").
 * @param {string|null|undefined} isoString
 * @returns {string}
 */
export function formatRelativeTime(isoString) {
  if (!isoString) return '';
  const ms = Date.parse(isoString);
  if (!Number.isFinite(ms)) return '';

  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return formatTimestamp(isoString);
}

/**
 * Extracts up to 2 uppercase initials from a teammate's display name.
 * @param {string|null|undefined} displayName
 * @returns {string}
 */
export function getInitials(displayName) {
  if (!displayName || typeof displayName !== 'string') return '?';
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
