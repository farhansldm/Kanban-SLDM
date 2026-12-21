import React from 'react';
import { AlertTriangle, Check, RefreshCw } from 'lucide-react';
import { TASK_STATUS_META } from '../../../shared/constants.js';

function formatFieldDisplay(field, val, peopleMap) {
  if (val === null || val === undefined || val === '') return 'None';
  if (field === 'status') return TASK_STATUS_META[val]?.label || val;
  if (field === 'assigneeId') return peopleMap.get(val) || val;
  if (field === 'isBlocked') return val ? 'Blocked' : 'Not blocked';
  return String(val);
}

/**
 * Blueprint Section 3 conflict rule + Non-destructive merge enhancement:
 * "Show save failures, retry safely, and refresh conflicts before the user reapplies an edit."
 */
export function ConflictDiffAlert({
  baseTask,
  draftValues,
  latestServerTask,
  assignablePeople = [],
  isReapplying = false,
  onDiscardAndLoadLatest,
  onReapplyEditedFields,
}) {
  if (!latestServerTask || !baseTask) return null;

  const peopleMap = new Map();
  for (const p of assignablePeople) {
    peopleMap.set(p.id, p.displayName);
  }
  if (baseTask.assignee) {
    peopleMap.set(baseTask.assignee.id, baseTask.assignee.displayName);
  }
  if (latestServerTask.assignee) {
    peopleMap.set(latestServerTask.assignee.id, latestServerTask.assignee.displayName);
  }

  const fields = [
    { key: 'title', label: 'Title' },
    { key: 'status', label: 'Stage' },
    { key: 'assigneeId', label: 'Owner' },
    { key: 'dueDate', label: 'Due Date' },
    { key: 'link', label: 'Link' },
    { key: 'description', label: 'Description' },
    { key: 'isBlocked', label: 'Blocked Flag' },
    { key: 'blockedReason', label: 'Blocker Note' },
  ];

  const normalize = (v) => (v === '' || v === undefined ? null : v);

  const changedRows = fields
    .map((f) => {
      const baseVal = normalize(baseTask[f.key]);
      const draftVal = normalize(draftValues[f.key]);
      const serverVal = normalize(latestServerTask[f.key]);
      const userEdited = draftVal !== baseVal;
      const serverEdited = serverVal !== baseVal;

      if (!userEdited && !serverEdited) return null;
      return {
        ...f,
        userEdited,
        serverEdited,
        draftDisplay: formatFieldDisplay(f.key, draftVal, peopleMap),
        serverDisplay: formatFieldDisplay(f.key, serverVal, peopleMap),
      };
    })
    .filter(Boolean);

  return (
    <div
      role="alert"
      className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 shadow-sm"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-amber-950">
            Version conflict detected (your draft was based on v{baseTask.version}; latest is v
            {latestServerTask.version})
          </p>
          <p className="mt-0.5 text-amber-900">
            Another teammate saved changes to this card first. Review the difference below, then
            either load their version or reapply only the fields you edited onto v
            {latestServerTask.version}.
          </p>

          {changedRows.length > 0 ? (
            <div className="mt-2.5 overflow-x-auto rounded-lg border border-amber-200 bg-white">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-amber-100 bg-amber-50/60 text-amber-900">
                  <tr>
                    <th className="px-2.5 py-1.5 font-semibold">Field</th>
                    <th className="px-2.5 py-1.5 font-semibold">
                      Latest on Server (v{latestServerTask.version})
                    </th>
                    <th className="px-2.5 py-1.5 font-semibold">Your Unsaved Draft</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {changedRows.map((row) => (
                    <tr key={row.key}>
                      <td className="px-2.5 py-1.5 font-medium text-slate-900">
                        {row.label}
                      </td>
                      <td className="max-w-[180px] truncate px-2.5 py-1.5">
                        {row.serverDisplay}
                        {row.serverEdited ? (
                          <span className="ml-1.5 rounded bg-blue-50 px-1 py-0.5 text-[10px] font-medium text-blue-700">
                            Updated
                          </span>
                        ) : null}
                      </td>
                      <td className="max-w-[180px] truncate px-2.5 py-1.5">
                        {row.draftDisplay}
                        {row.userEdited ? (
                          <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-medium text-amber-900">
                            Your edit
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isReapplying}
              onClick={onReapplyEditedFields}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-900 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {isReapplying
                ? 'Reapplying…'
                : `Reapply my edited fields onto v${latestServerTask.version}`}
            </button>

            <button
              type="button"
              disabled={isReapplying}
              onClick={onDiscardAndLoadLatest}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Discard my draft &amp; load v{latestServerTask.version}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
