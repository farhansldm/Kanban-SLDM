import React, { useMemo, useState } from 'react';
import { AlertCircle, FilterX, Inbox, Plus } from 'lucide-react';
import {
  TASK_STATUS,
  TASK_STATUS_LIST,
  TASK_STATUS_META,
} from '../../../shared/constants.js';
import { hasActiveBoardFilters } from '../../lib/url-state.js';
import { KanbanColumn } from './KanbanColumn.jsx';

/**
 * Blueprint Section 3 responsive layout:
 * - Desktop: show the 3 fixed columns side by side.
 * - Mobile: use status tabs with counts so touch navigation is fast and readable.
 * - Show a clear message when filters return zero cards.
 */
const wideBoard = window.matchMedia('(min-width: 1024px)');
function subscribeLayout(listener) {
  wideBoard.addEventListener('change', listener);
  return () => wideBoard.removeEventListener('change', listener);
}

export function KanbanBoard({
  columns,
  totalMatchingCards,
  filters,
  activeProject,
  isLoading,
  error,
  movingTaskId,
  loadingMoreStatus,
  onOpenTask,
  onMoveStatus,
  onFilterByLabel,
  onLoadMore,
  onResetFilters,
  onRetryLoad,
  onOpenNewTask,
}) {
  const desktop = React.useSyncExternalStore(subscribeLayout, () => wideBoard.matches);
  const [mobileStatusTab, setMobileStatusTab] = useState(TASK_STATUS.IN_PROGRESS);
  const [draggedTask, setDraggedTask] = useState(null);

  const taskLookup = useMemo(() => {
    const map = new Map();
    for (const status of TASK_STATUS_LIST) {
      for (const item of columns[status]?.items || []) {
        map.set(item.id, item);
      }
    }
    return map;
  }, [columns]);

  const handleDropCardOnStatus = (taskId, nextStatus) => {
    const card = draggedTask?.id === taskId ? draggedTask : taskLookup.get(taskId);
    setDraggedTask(null);
    if (!card || card.status === nextStatus || card.isProjectArchived) {
      return;
    }
    onMoveStatus(card, nextStatus);
  };

  if (error) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto h-8 w-8 text-rose-600" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Unable to load board cards
          </h2>
          <p className="mt-1 text-xs text-slate-600">{error.message}</p>
          <button
            type="button"
            onClick={onRetryLoad}
            className="mt-4 inline-flex items-center rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading Kanban board"
        className="grid flex-1 grid-cols-1 gap-4 p-4 sm:px-6 lg:grid-cols-3"
      >
        {TASK_STATUS_LIST.map((status) => (
          <div
            key={status}
            className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-100/70 p-3"
          >
            <div className="h-5 w-32 animate-pulse rounded bg-slate-200" />
            <div className="h-28 animate-pulse rounded-xl bg-white" />
            <div className="h-28 animate-pulse rounded-xl bg-white" />
          </div>
        ))}
      </div>
    );
  }

  const filtersAreNarrowed =
    hasActiveBoardFilters(filters) || filters.view === 'mine';

  return (
    <div className="flex flex-1 flex-col p-4 sm:px-6">
      {/* Explicit Zero-Cards Banner when filters match 0 tasks (Blueprint Sec 3) */}
      {totalMatchingCards === 0 ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
              <Inbox className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-semibold text-slate-900">
                {filtersAreNarrowed
                  ? 'Zero cards match your current filters'
                  : 'No tasks recorded on this board yet'}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {filtersAreNarrowed
                  ? 'Clear or broaden your filters to see tasks across other projects, labels, or teammates.'
                  : 'Create the first task card to begin tracking work across Pending, In Progress, and Done.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {filtersAreNarrowed ? (
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <FilterX className="h-3.5 w-3.5" />
                Reset filters
              </button>
            ) : null}

            {!activeProject?.isArchived ? (
              <button
                type="button"
                onClick={onOpenNewTask}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <Plus className="h-3.5 w-3.5" />
                New Task
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {!desktop ? (<>
      <div
        role="tablist"
        aria-label="Workflow stage tabs"
        className="mb-3 grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 lg:hidden"
      >
        {TASK_STATUS_LIST.map((status) => {
          const meta = TASK_STATUS_META[status];
          const count = columns[status]?.totalCount || 0;
          const isSelected = mobileStatusTab === status;

          return (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setMobileStatusTab(status)}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                isSelected
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{meta.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                  isSelected
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Mobile Active Column (< lg) */}
      <div className="flex-1 lg:hidden">
        <KanbanColumn
          status={mobileStatusTab}
          column={columns[mobileStatusTab]}
          activeLabelFilter={filters.label}
          movingTaskId={movingTaskId}
          loadingMore={loadingMoreStatus === mobileStatusTab}
          isDragActive={Boolean(draggedTask)}
          onOpenTask={onOpenTask}
          onMoveStatus={onMoveStatus}
          onFilterByLabel={onFilterByLabel}
          onLoadMore={onLoadMore}
          onDragStartCard={setDraggedTask}
          onDragEndCard={() => setDraggedTask(null)}
          onDropCardOnStatus={handleDropCardOnStatus}
        />
      </div>

      </>) : (
      <div className="hidden flex-1 grid-cols-3 items-start gap-4 lg:grid">
        {TASK_STATUS_LIST.map((status) => (
          <KanbanColumn
            key={status}
            status={status}
            column={columns[status]}
            activeLabelFilter={filters.label}
            movingTaskId={movingTaskId}
            loadingMore={loadingMoreStatus === status}
            isDragActive={Boolean(draggedTask)}
            onOpenTask={onOpenTask}
            onMoveStatus={onMoveStatus}
            onFilterByLabel={onFilterByLabel}
            onLoadMore={onLoadMore}
            onDragStartCard={setDraggedTask}
            onDragEndCard={() => setDraggedTask(null)}
            onDropCardOnStatus={handleDropCardOnStatus}
          />
        ))}
      </div>)}
    </div>
  );
}
