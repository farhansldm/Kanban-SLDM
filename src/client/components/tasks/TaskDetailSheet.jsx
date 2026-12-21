import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ExternalLink,
  History,
  Lock,
  RotateCw,
  X,
} from 'lucide-react';
import {
  LIMITS,
  TASK_STATUS,
  TASK_STATUS_LIST,
  TASK_STATUS_META,
} from '../../../shared/constants.js';
import { ERROR_CODES } from '../../../shared/errors.js';
import { tasksApi } from '../../lib/api-client.js';
import { formatTimestamp } from '../../lib/dates.js';
import { AreaBadge, LabelPill, TaskStatusBadge } from '../ui/Badge.jsx';
import { ConflictDiffAlert } from './ConflictDiffAlert.jsx';
import { TaskHistoryList } from './TaskHistoryList.jsx';

function extractDraftFromTask(task) {
  return {
    title: task.title || '',
    description: task.description || '',
    status: task.status || TASK_STATUS.PENDING,
    assigneeId: task.assigneeId || '',
    dueDate: task.dueDate || '',
    link: task.link || '',
    isBlocked: Boolean(task.isBlocked),
    blockedReason: task.blockedReason || '',
  };
}

export function TaskDetailSheet({
  taskId,
  assignablePeople = [],
  onClose,
  onTaskUpdated,
}) {
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  const [baseTask, setBaseTask] = useState(null);
  const [draft, setDraft] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [conflictServerTask, setConflictServerTask] = useState(null);

  const loadTask = useCallback(async (id, signal) => {
    setIsLoading(true);
    setLoadError(null);
    setSaveError(null);
    setConflictServerTask(null);
    try {
      const data = await tasksApi.getDetail(id, signal);
      if (signal?.aborted) return;
      setBaseTask(data.task);
      setDraft(extractDraftFromTask(data.task));
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      setLoadError(err);
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!taskId) {
      setBaseTask(null);
      setDraft(null);
      setConflictServerTask(null);
      setSaveError(null);
      return undefined;
    }

    const controller = new AbortController();
    loadTask(taskId, controller.signal);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', handleEscape);

    return () => {
      controller.abort();
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleEscape);
    };
  }, [taskId, loadTask]);

  if (!taskId) return null;

  const isReadOnly = Boolean(baseTask?.isProjectArchived);

  const isDirty = Boolean(
    baseTask &&
      draft &&
      (draft.title.trim() !== baseTask.title ||
        draft.description.trim() !== (baseTask.description || '') ||
        draft.status !== baseTask.status ||
        (draft.assigneeId || null) !== (baseTask.assigneeId || null) ||
        (draft.dueDate || null) !== (baseTask.dueDate || null) ||
        (draft.link.trim() || null) !== (baseTask.link || null) ||
        Boolean(draft.isBlocked) !== Boolean(baseTask.isBlocked) ||
        (draft.isBlocked ? draft.blockedReason.trim() || null : null) !==
          (baseTask.blockedReason || null))
  );

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    if (!baseTask || !draft || isReadOnly) return;

    if (draft.status === TASK_STATUS.IN_PROGRESS && !draft.assigneeId) {
      setSaveError({
        message: 'Moving or keeping a task in In Progress requires an active owner.',
        isNetworkError: false,
      });
      return;
    }

    setIsSaving(true);
    setSaveError(null);

    try {
      const payload = {
        version: baseTask.version,
        title: draft.title.trim(),
        description: draft.description.trim(),
        status: draft.status,
        assigneeId: draft.assigneeId || null,
        dueDate: draft.dueDate || null,
        link: draft.link.trim() || null,
        isBlocked: Boolean(draft.isBlocked),
        blockedReason:
          draft.isBlocked && draft.blockedReason.trim()
            ? draft.blockedReason.trim()
            : null,
      };

      const data = await tasksApi.update(baseTask.id, payload);
      setBaseTask(data.task);
      setDraft(extractDraftFromTask(data.task));
      setConflictServerTask(null);
      onTaskUpdated(data.task);
    } catch (err) {
      if (err.code === ERROR_CODES.VERSION_CONFLICT && err.details?.current) {
        setConflictServerTask(err.details.current);
      } else {
        setSaveError(err);
      }
    } finally {
      setIsSaving(false);
    }
  };

  /**
   * Non-destructive 409 conflict resolution: applies ONLY the fields the user
   * actually changed relative to `baseTask` onto `conflictServerTask.version`.
   */
  const handleReapplyEditedFields = async () => {
    if (!baseTask || !draft || !conflictServerTask) return;

    const patch = { version: conflictServerTask.version };
    if (draft.title.trim() !== baseTask.title) patch.title = draft.title.trim();
    if (draft.description.trim() !== (baseTask.description || '')) {
      patch.description = draft.description.trim();
    }
    if (draft.status !== baseTask.status) patch.status = draft.status;
    if ((draft.assigneeId || null) !== (baseTask.assigneeId || null)) {
      patch.assigneeId = draft.assigneeId || null;
    }
    if ((draft.dueDate || null) !== (baseTask.dueDate || null)) {
      patch.dueDate = draft.dueDate || null;
    }
    if ((draft.link.trim() || null) !== (baseTask.link || null)) {
      patch.link = draft.link.trim() || null;
    }
    if (Boolean(draft.isBlocked) !== Boolean(baseTask.isBlocked)) {
      patch.isBlocked = Boolean(draft.isBlocked);
    }
    const nextReason =
      draft.isBlocked && draft.blockedReason.trim() ? draft.blockedReason.trim() : null;
    if (nextReason !== (baseTask.blockedReason || null)) {
      patch.blockedReason = nextReason;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const data = await tasksApi.update(baseTask.id, patch);
      setBaseTask(data.task);
      setDraft(extractDraftFromTask(data.task));
      setConflictServerTask(null);
      onTaskUpdated(data.task);
    } catch (err) {
      if (err.code === ERROR_CODES.VERSION_CONFLICT && err.details?.current) {
        setConflictServerTask(err.details.current);
      } else {
        setSaveError(err);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscardAndLoadLatest = () => {
    if (!conflictServerTask) return;
    setBaseTask(conflictServerTask);
    setDraft(extractDraftFromTask(conflictServerTask));
    setConflictServerTask(null);
    setSaveError(null);
    onTaskUpdated(conflictServerTask);
  };

  // Preserve historical inactive assignee in dropdown if currently assigned to this task
  const currentInactiveAssignee =
    baseTask?.assignee && baseTask.assignee.isInactive ? baseTask.assignee : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Task details"
    >
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl">
        {/* Drawer Header */}
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          {baseTask ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <AreaBadge area={baseTask.projectArea} />
              <span className="truncate text-xs font-semibold text-slate-700">
                {baseTask.projectTitle}
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                v{baseTask.version}
              </span>
            </div>
          ) : (
            <span className="text-xs font-medium text-slate-500">Task details</span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close task details"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Body */}
        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">
          {isLoading ? (
            <div className="space-y-4 py-4">
              <div className="h-6 w-3/4 animate-pulse rounded bg-slate-200" />
              <div className="h-24 animate-pulse rounded-lg bg-slate-100" />
              <div className="h-12 animate-pulse rounded-lg bg-slate-100" />
            </div>
          ) : loadError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
              <p className="font-semibold">Unable to load task details</p>
              <p className="mt-1">{loadError.message}</p>
              <button
                type="button"
                onClick={() => loadTask(taskId)}
                className="mt-3 rounded-lg bg-rose-700 px-3 py-1.5 font-semibold text-white hover:bg-rose-800"
              >
                Retry
              </button>
            </div>
          ) : baseTask && draft ? (
            <form id="task-detail-form" onSubmit={handleSave} className="space-y-5">
              {/* Archived Read-Only Notice */}
              {isReadOnly ? (
                <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <Lock className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    This project is archived. Task fields and stage transitions are read-only
                    until an Admin restores the project.
                  </span>
                </div>
              ) : null}

              {/* Version Conflict Merger */}
              {conflictServerTask ? (
                <ConflictDiffAlert
                  baseTask={baseTask}
                  draftValues={draft}
                  latestServerTask={conflictServerTask}
                  assignablePeople={assignablePeople}
                  isReapplying={isSaving}
                  onDiscardAndLoadLatest={handleDiscardAndLoadLatest}
                  onReapplyEditedFields={handleReapplyEditedFields}
                />
              ) : null}

              {/* Save / Network Error Banner with Safe Retry */}
              {saveError ? (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <div>
                      <p className="font-semibold">Save failed</p>
                      <p className="mt-0.5">{saveError.message}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={isSaving}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-rose-700 px-2.5 py-1 font-semibold text-white hover:bg-rose-800"
                  >
                    <RotateCw className="h-3 w-3" />
                    Retry
                  </button>
                </div>
              ) : null}

              {/* Project Labels */}
              {baseTask.projectLabels?.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {baseTask.projectLabels.map((lbl) => (
                    <LabelPill key={lbl} label={lbl} />
                  ))}
                </div>
              ) : null}

              {/* Title */}
              <div>
                <label
                  htmlFor="detail-task-title"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Task Title
                </label>
                <input
                  id="detail-task-title"
                  type="text"
                  disabled={isReadOnly}
                  maxLength={LIMITS.TASK_TITLE_MAX}
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-600"
                />
              </div>

              {/* Status & Owner */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="detail-task-status"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Workflow Stage
                  </label>
                  <select
                    id="detail-task-status"
                    disabled={isReadOnly}
                    value={draft.status}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-500 disabled:bg-slate-50"
                  >
                    {TASK_STATUS_LIST.map((st) => (
                      <option key={st} value={st}>
                        {TASK_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="detail-task-assignee"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Owner{' '}
                    {draft.status === TASK_STATUS.IN_PROGRESS ? (
                      <span className="text-rose-600">*</span>
                    ) : null}
                  </label>
                  <select
                    id="detail-task-assignee"
                    disabled={isReadOnly}
                    value={draft.assigneeId}
                    onChange={(e) => setDraft({ ...draft, assigneeId: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 disabled:bg-slate-50"
                  >
                    <option value="">Unassigned</option>
                    {currentInactiveAssignee ? (
                      <option value={currentInactiveAssignee.id} disabled>
                        {currentInactiveAssignee.displayName} (Inactive)
                      </option>
                    ) : null}
                    {assignablePeople.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.displayName} ({p.email})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Due Date & External Link */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="detail-task-due"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Calendar Due Date
                  </label>
                  <input
                    id="detail-task-due"
                    type="date"
                    disabled={isReadOnly}
                    value={draft.dueDate}
                    onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="detail-task-link"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Deliverable / Spec Link
                    </label>
                    {baseTask.link ? (
                      <a
                        href={baseTask.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline"
                      >
                        Open link
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                  <input
                    id="detail-task-link"
                    type="url"
                    disabled={isReadOnly}
                    maxLength={LIMITS.TASK_LINK_MAX}
                    value={draft.link}
                    onChange={(e) => setDraft({ ...draft, link: e.target.value })}
                    placeholder="https://..."
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 disabled:bg-slate-50"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label
                  htmlFor="detail-task-desc"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Description &amp; Notes
                </label>
                <textarea
                  id="detail-task-desc"
                  rows={5}
                  disabled={isReadOnly}
                  maxLength={LIMITS.TASK_DESCRIPTION_MAX}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="Add context, links, QA checklist, or review notes…"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 disabled:bg-slate-50"
                />
              </div>

              {/* Blocker Toggle */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    disabled={isReadOnly}
                    checked={draft.isBlocked}
                    onChange={(e) => setDraft({ ...draft, isBlocked: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  Mark card as blocked
                </label>

                {draft.isBlocked ? (
                  <input
                    type="text"
                    disabled={isReadOnly}
                    maxLength={LIMITS.TASK_BLOCKED_REASON_MAX}
                    value={draft.blockedReason}
                    onChange={(e) =>
                      setDraft({ ...draft, blockedReason: e.target.value })
                    }
                    placeholder="Short blocker note shown on card…"
                    className="mt-2 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                ) : null}
              </div>

              {/* Metadata Summary */}
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-[11px] text-slate-600">
                <div>
                  <span className="text-slate-400">Current stage:</span>{' '}
                  <TaskStatusBadge status={baseTask.status} />
                </div>
                <div>
                  <span className="text-slate-400">Stage age:</span>{' '}
                  <strong className="font-medium text-slate-800">
                    {baseTask.stageAgeDays} day{baseTask.stageAgeDays === 1 ? '' : 's'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400">Created:</span>{' '}
                  {formatTimestamp(baseTask.createdAt)}
                </div>
                <div>
                  <span className="text-slate-400">Completed:</span>{' '}
                  {baseTask.completedAt ? formatTimestamp(baseTask.completedAt) : '—'}
                </div>
              </div>

              {/* Compact Audit History */}
              <div className="border-t border-slate-200 pt-4">
                <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <History className="h-3.5 w-3.5 text-slate-500" />
                  Stage &amp; Assignment History
                </div>
                <TaskHistoryList events={baseTask.events} />
              </div>
            </form>
          ) : null}
        </div>

        {/* Sticky Footer */}
        {baseTask && !isReadOnly ? (
          <footer className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
            <span className="text-[11px] text-slate-500">
              {isDirty ? 'Unsaved changes' : `Saved · v${baseTask.version}`}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Close
              </button>
              <button
                type="submit"
                form="task-detail-form"
                disabled={isSaving || !isDirty || !draft?.title.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {isSaving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </footer>
        ) : null}
      </div>
    </div>
  );
}
