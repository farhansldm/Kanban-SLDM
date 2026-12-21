import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { TASK_STATUS_META } from '../../../shared/constants.js';
import { TaskCard } from './TaskCard.jsx';

const HEADER_ACCENTS = Object.freeze({
  pending: 'bg-slate-400',
  in_progress: 'bg-blue-600',
  done: 'bg-emerald-600',
});

export function KanbanColumn({
  status,
  column,
  activeLabelFilter,
  movingTaskId,
  loadingMore = false,
  isDragActive = false,
  onOpenTask,
  onMoveStatus,
  onFilterByLabel,
  onLoadMore,
  onDragStartCard,
  onDragEndCard,
  onDropCardOnStatus,
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const meta = TASK_STATUS_META[status];
  const dotColor = HEADER_ACCENTS[status] || 'bg-slate-400';

  const items = column?.items || [];
  const totalCount = column?.totalCount || 0;
  const hasMore = Boolean(column?.hasMore);

  return (
    <section
      aria-label={`${meta.label} column (${totalCount} tasks)`}
      onDragOver={(e) => {
        if (!isDragActive) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={() => {
        if (isDragOver) setIsDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const taskId = e.dataTransfer.getData('text/plain');
        if (taskId && typeof onDropCardOnStatus === 'function') {
          onDropCardOnStatus(taskId, status);
        }
      }}
      className={`flex min-h-[320px] flex-col rounded-xl border transition-colors ${
        isDragOver
          ? 'border-blue-400 bg-blue-50/50 ring-2 ring-blue-500/20'
          : 'border-slate-200/90 bg-slate-100/75'
      }`}
    >
      {/* Column Stage Header & Count */}
      <header className="flex items-center justify-between gap-2 border-b border-slate-200/80 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${dotColor}`} />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            {meta.label}
          </h2>
          <span
            className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200"
            aria-label={`${totalCount} cards in ${meta.label}`}
          >
            {totalCount}
          </span>
        </div>
        <span className="hidden text-[11px] text-slate-600 xl:inline">
          {meta.shortHint}
        </span>
      </header>

      {/* Cards Stack */}
      <div className="flex flex-1 flex-col gap-2.5 p-2.5">
        {items.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-300/80 px-4 py-10 text-center">
            <p className="text-xs text-slate-500">{meta.emptyHint}</p>
          </div>
        ) : (
          items.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              activeLabelFilter={activeLabelFilter}
              isMoving={movingTaskId === task.id}
              onOpenTask={onOpenTask}
              onMoveStatus={onMoveStatus}
              onFilterByLabel={onFilterByLabel}
              onDragStartCard={onDragStartCard}
              onDragEndCard={onDragEndCard}
            />
          ))
        )}

        {/* Per-Column Cursor Pagination */}
        {hasMore ? (
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => onLoadMore(status)}
            className="mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-2 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <ChevronDown className="h-3.5 w-3.5" />
            {loadingMore
              ? 'Loading more…'
              : `Load more (${items.length} of ${totalCount})`}
          </button>
        ) : null}
      </div>
    </section>
  );
}
