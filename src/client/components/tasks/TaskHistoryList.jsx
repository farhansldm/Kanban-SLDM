import React from 'react';
import { TASK_EVENT_TYPES, TASK_STATUS_META } from '../../../shared/constants.js';
import { formatTimestamp } from '../../lib/dates.js';

function PersonRef({ person, fallback = 'Unassigned' }) {
  if (!person) {
    return <span className="italic text-slate-500">{fallback}</span>;
  }
  return (
    <span className="font-medium text-slate-800">
      {person.displayName}
      {person.isInactive ? (
        <span className="ml-1 rounded bg-slate-100 px-1 py-0.5 text-[10px] font-normal text-slate-500">
          Inactive
        </span>
      ) : null}
    </span>
  );
}

/**
 * Blueprint Section 5 Task Events:
 * "Record create, assignment, and status changes only. Keep user and project
 *  references when those records are inactive."
 */
export function TaskHistoryList({ events = [] }) {
  if (!events || events.length === 0) {
    return (
      <p className="text-xs text-slate-400">No stage or assignment history recorded yet.</p>
    );
  }

  const renderDescription = (evt) => {
    if (evt.eventType === TASK_EVENT_TYPES.CREATED) {
      const stageLabel = TASK_STATUS_META[evt.newStatus]?.label || evt.newStatus;
      return (
        <>
          <PersonRef person={evt.actor} /> created task in{' '}
          <span className="font-semibold text-slate-800">{stageLabel}</span>
          {evt.newAssignee ? (
            <>
              {' '}
              assigned to <PersonRef person={evt.newAssignee} />
            </>
          ) : null}
        </>
      );
    }

    if (evt.eventType === TASK_EVENT_TYPES.STATUS_CHANGED) {
      const fromLabel = TASK_STATUS_META[evt.oldStatus]?.label || evt.oldStatus;
      const toLabel = TASK_STATUS_META[evt.newStatus]?.label || evt.newStatus;
      return (
        <>
          <PersonRef person={evt.actor} /> moved stage from{' '}
          <span className="font-medium text-slate-700">{fromLabel}</span> to{' '}
          <span className="font-semibold text-slate-900">{toLabel}</span>
        </>
      );
    }

    if (evt.eventType === TASK_EVENT_TYPES.ASSIGNEE_CHANGED) {
      if (!evt.oldAssignee && evt.newAssignee) {
        return (
          <>
            <PersonRef person={evt.actor} /> assigned{' '}
            <PersonRef person={evt.newAssignee} />
          </>
        );
      }
      if (evt.oldAssignee && !evt.newAssignee) {
        return (
          <>
            <PersonRef person={evt.actor} /> unassigned{' '}
            <PersonRef person={evt.oldAssignee} />
          </>
        );
      }
      return (
        <>
          <PersonRef person={evt.actor} /> reassigned from{' '}
          <PersonRef person={evt.oldAssignee} /> to{' '}
          <PersonRef person={evt.newAssignee} />
        </>
      );
    }

    return null;
  };

  return (
    <ol className="relative space-y-3 border-l border-slate-200 pl-4">
      {events.map((evt) => (
        <li key={evt.id} className="relative text-xs leading-relaxed text-slate-600">
          <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-slate-400" />
          <div>{renderDescription(evt)}</div>
          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
            <span>{formatTimestamp(evt.createdAt)}</span>
            <span>·</span>
            <span>v{evt.taskVersion}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}
