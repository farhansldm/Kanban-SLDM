import React from 'react';
import {
  AlertOctagon,
  Calendar,
  Clock,
  ExternalLink,
  Lock,
} from 'lucide-react';
import { describeDueDateState, getInitials } from '../../lib/dates.js';
import { AreaBadge, LabelPill } from '../ui/Badge.jsx';
import { StatusActionMenu } from './StatusActionMenu.jsx';

export function TaskCard({
  task,
  activeLabelFilter = '',
  isMoving = false,
  onOpenTask,
  onMoveStatus,
  onFilterByLabel,
  onDragStartCard,
  onDragEndCard,
}) {
  const dueInfo = describeDueDateState(task.dueDate, task.status);
  const isReadOnly = Boolean(task.isProjectArchived);

  const handleCardKeyDown = (event) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpenTask(task.id);
    }
  };

  const dueToneClasses = {
    overdue: 'bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-200 font-semibold',
    today: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200 font-semibold',
    soon: 'bg-amber-50/60 text-amber-800',
    upcoming: 'text-slate-500',
    completed: 'text-slate-400 line-through',
  };

  return (
    <article
      tabIndex={0}
      role="button"
      aria-label={`Open task: ${task.title}`}
      draggable={!isReadOnly && !isMoving}
      onDragStart={(e) => {
        if (isReadOnly) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', task.id);
        if (typeof onDragStartCard === 'function') {
          onDragStartCard(task);
        }
      }}
      onDragEnd={() => {
        if (typeof onDragEndCard === 'function') {
          onDragEndCard();
        }
      }}
      onClick={() => onOpenTask(task.id)}
      onKeyDown={handleCardKeyDown}
      className={`group relative flex flex-col rounded-xl border bg-white p-3.5 shadow-card transition-all hover:border-slate-300 hover:shadow-cardHover ${
        task.isBlocked && task.status !== 'done'
          ? 'border-rose-300'
          : 'border-slate-200'
      } ${isMoving ? 'opacity-60' : ''}`}
    >
      {/* Top Row: Project Name + Work Area + Accessible Status Menu */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <AreaBadge area={task.projectArea} />
          <span className="truncate text-xs font-medium text-slate-600">
            {task.projectTitle}
          </span>
        </div>

        {isReadOnly ? (
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200"
            title="Archived project (read-only)"
          >
            <Lock className="h-2.5 w-2.5" />
            Read-only
          </span>
        ) : (
          <StatusActionMenu
            currentStatus={task.status}
            isSaving={isMoving}
            compact={true}
            onSelectStatus={(nextStatus) => onMoveStatus(task, nextStatus)}
          />
        )}
      </div>

      {/* Card Title */}
      <h3 className="mt-2 text-sm font-semibold leading-snug text-slate-900 group-hover:text-blue-700">
        {task.title}
      </h3>

      {/* Blocker Callout */}
      {task.isBlocked && task.status !== 'done' ? (
        <div className="mt-2 flex items-start gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] text-rose-900">
          <AlertOctagon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
          <span className="line-clamp-2">
            <strong className="font-semibold">Blocked:</strong>{' '}
            {task.blockedReason || 'Waiting on external dependency'}
          </span>
        </div>
      ) : null}

      {/* Project Platform & Channel Labels */}
      {task.projectLabels && task.projectLabels.length > 0 ? (
        <div
          className="mt-2.5 flex flex-wrap gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {task.projectLabels.map((lbl) => (
            <LabelPill
              key={lbl}
              label={lbl}
              active={
                Boolean(activeLabelFilter) &&
                activeLabelFilter.toLowerCase() === lbl.toLowerCase()
              }
              onClick={
                typeof onFilterByLabel === 'function'
                  ? () => onFilterByLabel(lbl)
                  : undefined
              }
            />
          ))}
        </div>
      ) : null}

      {/* Bottom Footer: Assignee + Due Date / Stage Age / Link */}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
        {/* Assignee (with Inactive marker when deactivated per Blueprint Sec 3) */}
        <div className="flex min-w-0 items-center gap-1.5">
          {task.assignee ? (
            <>
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                  task.assignee.isInactive
                    ? 'bg-slate-200 text-slate-500'
                    : 'bg-slate-800 text-white'
                }`}
              >
                {getInitials(task.assignee.displayName)}
              </span>
              <span
                className={`truncate text-xs ${
                  task.assignee.isInactive
                    ? 'text-slate-500'
                    : 'font-medium text-slate-700'
                }`}
              >
                {task.assignee.displayName}
              </span>
              {task.assignee.isInactive ? (
                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 ring-1 ring-inset ring-slate-300">
                  Inactive
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-xs italic text-slate-400">Unassigned</span>
          )}
        </div>

        {/* Metadata Indicators: Link, Stale Stage Age, Due Date */}
        <div className="flex shrink-0 items-center gap-1.5 text-[11px]">
          {task.link ? (
            <a
              href={task.link}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-blue-600"
              title="Open attached deliverable link"
              aria-label="Open attached deliverable link"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}

          {task.isStale ? (
            <span
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-amber-800 bg-amber-50 ring-1 ring-inset ring-amber-200"
              title={`${task.stageAgeDays} days in In Progress`}
            >
              <Clock className="h-3 w-3" />
              {task.stageAgeDays}d
            </span>
          ) : null}

          {dueInfo ? (
            <span
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
                dueToneClasses[dueInfo.kind] || 'text-slate-500'
              }`}
            >
              <Calendar className="h-3 w-3" />
              {dueInfo.label}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}
