/**
 * SLDM Kanban — Deep-Linkable URL Query Filter Serializer & Parser
 *
 * Syncs board view (`all` / `mine`), project, area, platform/channel label,
 * assignee, triage chip, search query, Done window, and active Task Detail modal
 * with the browser URL so any filtered view or card link can be shared directly.
 */

import {
  BOARD_VIEWS,
  TRIAGE_FILTER_LIST,
  WORK_AREAS,
} from '../../shared/constants.js';

export const DEFAULT_BOARD_FILTERS = Object.freeze({
  view: BOARD_VIEWS.ALL,
  area: '',
  projectId: '',
  label: '',
  assigneeId: '',
  q: '',
  triage: '',
  doneWindowDays: '14',
  taskId: '',
});

/**
 * Parses URLSearchParams into a normalized board filter state object.
 * @param {URLSearchParams} searchParams
 */
export function parseBoardFiltersFromSearch(searchParams) {
  const rawView = searchParams.get('view');
  const view = rawView === BOARD_VIEWS.MINE ? BOARD_VIEWS.MINE : BOARD_VIEWS.ALL;

  const rawArea = searchParams.get('area') || '';
  const area = WORK_AREAS.includes(rawArea) ? rawArea : '';

  const projectId = (searchParams.get('projectId') || '').trim();
  const label = (searchParams.get('label') || '').trim();
  const assigneeId = (searchParams.get('assigneeId') || '').trim();
  const q = (searchParams.get('q') || '').trim();

  const rawTriage = searchParams.get('triage') || '';
  const triage = TRIAGE_FILTER_LIST.includes(rawTriage) ? rawTriage : '';

  const rawDoneWindow = searchParams.get('doneWindowDays') || '14';
  const doneWindowDays =
    rawDoneWindow === 'all' || rawDoneWindow === '30' || rawDoneWindow === '14'
      ? rawDoneWindow
      : '14';

  const taskId = (searchParams.get('task') || '').trim();

  return {
    view,
    area,
    projectId,
    label,
    assigneeId,
    q,
    triage,
    doneWindowDays,
    taskId,
  };
}

/**
 * Serializes board filter state back into a compact query string (omitting defaults).
 * @param {typeof DEFAULT_BOARD_FILTERS} filters
 * @returns {string}
 */
export function serializeBoardFiltersToSearch(filters) {
  const params = new URLSearchParams();

  if (filters.view && filters.view !== BOARD_VIEWS.ALL) {
    params.set('view', filters.view);
  }
  if (filters.area) {
    params.set('area', filters.area);
  }
  if (filters.projectId) {
    params.set('projectId', filters.projectId);
  }
  if (filters.label) {
    params.set('label', filters.label);
  }
  if (filters.assigneeId) {
    params.set('assigneeId', filters.assigneeId);
  }
  if (filters.q) {
    params.set('q', filters.q);
  }
  if (filters.triage) {
    params.set('triage', filters.triage);
  }
  if (filters.doneWindowDays && filters.doneWindowDays !== '14') {
    params.set('doneWindowDays', filters.doneWindowDays);
  }
  if (filters.taskId) {
    params.set('task', filters.taskId);
  }

  const str = params.toString();
  return str ? `?${str}` : '';
}

/**
 * Returns true if any filter narrows the default board view.
 * @param {typeof DEFAULT_BOARD_FILTERS} filters
 * @returns {boolean}
 */
export function hasActiveBoardFilters(filters) {
  return Boolean(
    filters.area ||
      filters.projectId ||
      filters.label ||
      filters.assigneeId ||
      filters.q ||
      filters.triage
  );
}
