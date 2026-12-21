/**
 * SLDM Kanban — 3-Column Board Query, Per-Column Cursor Paging & Move Hook
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS, TASK_STATUS } from '../../shared/constants.js';
import { tasksApi } from '../lib/api-client.js';

const EMPTY_COLUMN = Object.freeze({
  totalCount: 0,
  hasMore: false,
  nextCursor: null,
  items: [],
});

function createInitialColumns() {
  return {
    pending: { ...EMPTY_COLUMN, status: 'pending' },
    in_progress: { ...EMPTY_COLUMN, status: 'in_progress' },
    done: { ...EMPTY_COLUMN, status: 'done' },
  };
}

export function useBoardState(filters) {
  const [columns, setColumns] = useState(createInitialColumns);
  const [totalMatchingCards, setTotalMatchingCards] = useState(0);
  const [activeProject, setActiveProject] = useState(null);
  const [triageSummary, setTriageSummary] = useState({
    unassigned: 0,
    stale: 0,
    overdue: 0,
    blocked: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadingMoreStatus, setLoadingMoreStatus] = useState(null);
  const [error, setError] = useState(null);

  const abortRef = useRef(null);
  const pageRef = useRef(null);

  const buildBaseQuery = useCallback(
    () => ({
      view: filters.view,
      area: filters.area || undefined,
      projectId: filters.projectId || undefined,
      label: filters.label || undefined,
      assigneeId: filters.assigneeId || undefined,
      q: filters.q || undefined,
      triage: filters.triage || undefined,
      doneWindowDays: filters.doneWindowDays || '14',
      limit: LIMITS.DEFAULT_COLUMN_LIMIT,
    }),
    [
      filters.view,
      filters.area,
      filters.projectId,
      filters.label,
      filters.assigneeId,
      filters.q,
      filters.triage,
      filters.doneWindowDays,
    ]
  );

  const fetchBoard = useCallback(
    async ({ background = false } = {}) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      pageRef.current?.abort();
      pageRef.current = null;
      setLoadingMoreStatus(null);
      const controller = new AbortController();
      abortRef.current = controller;

      if (background) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);

      try {
        const data = await tasksApi.listBoard(buildBaseQuery(), controller.signal);
        if (controller.signal.aborted) return;
        setColumns(data.columns);
        setTotalMatchingCards(data.totalMatchingCards || 0);
        setActiveProject(data.activeProject || null);
        setTriageSummary(
          data.triageSummary || { unassigned: 0, stale: 0, overdue: 0, blocked: 0 }
        );
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        setError(err);
      } finally {
        if (abortRef.current === controller) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [buildBaseQuery]
  );

  useEffect(() => {
    fetchBoard({ background: false });
    return () => {
      pageRef.current?.abort();
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [fetchBoard]);

  /**
   * Loads the next cursor page for a single column (`pending`, `in_progress`, or `done`)
   * without resetting the other two columns.
   */
  const loadMoreForColumn = useCallback(
    async (status) => {
      const targetCol = columns[status];
      if (!targetCol || !targetCol.hasMore || !targetCol.nextCursor || loadingMoreStatus) {
        return;
      }

      if (pageRef.current || isRefreshing || isLoading) return;
      const controller = new AbortController();
      pageRef.current = controller;
      setLoadingMoreStatus(status);
      try {
        const cursorParamMap = {
          [TASK_STATUS.PENDING]: 'cursorPending',
          [TASK_STATUS.IN_PROGRESS]: 'cursorInProgress',
          [TASK_STATUS.DONE]: 'cursorDone',
        };
        const query = {
          ...buildBaseQuery(),
          column: status,
          [cursorParamMap[status]]: targetCol.nextCursor,
        };
        const data = await tasksApi.listBoard(query, controller.signal);
        if (controller.signal.aborted) return;
        const nextCol = data.columns[status];

        setColumns((prev) => {
          const existingIds = new Set(prev[status].items.map((item) => item.id));
          const appended = nextCol.items.filter((item) => !existingIds.has(item.id));
          return {
            ...prev,
            [status]: {
              ...nextCol,
              items: [...prev[status].items, ...appended],
            },
          };
        });
      } catch (err) {
        if (!controller.signal.aborted) setError(err);
      } finally {
        if (pageRef.current === controller) {
          pageRef.current = null;
          setLoadingMoreStatus(null);
        }
      }
    },
    [columns, loadingMoreStatus, buildBaseQuery, isRefreshing, isLoading]
  );

  const refreshBoard = useCallback(() => fetchBoard({ background: true }), [fetchBoard]);

  return {
    columns,
    totalMatchingCards,
    activeProject,
    triageSummary,
    isLoading,
    isRefreshing,
    loadingMoreStatus,
    error,
    refreshBoard,
    loadMoreForColumn,
  };
}
