import React, { useEffect, useState } from 'react';
import { AlertCircle, Plus, RotateCw } from 'lucide-react';
import {
  LIMITS,
  TASK_STATUS,
  TASK_STATUS_LIST,
  TASK_STATUS_META,
} from '../../../shared/constants.js';
import { tasksApi } from '../../lib/api-client.js';
import { createClientTaskId } from '../../lib/dates.js';
import { Modal } from '../ui/Modal.jsx';

/**
 * Blueprint Section 5 idempotency rule:
 * "Use a unique client-generated task ID to prevent duplicate creates after
 *  a connection failure. Reject mismatched replays."
 *
 * Notice: `clientTaskId` stays stable across network failure retries, and only
 * regenerates if the user alters form fields after a non-network conflict or opens a fresh modal.
 */
export function TaskCreateModal({
  isOpen,
  projects = [],
  assignablePeople = [],
  defaultProjectId = '',
  defaultAssigneeId = '',
  onClose,
  onCreated,
}) {
  const activeProjects = projects.filter((p) => !p.isArchived);

  const [clientTaskId, setClientTaskId] = useState(() => createClientTaskId());
  const [projectId, setProjectId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState(TASK_STATUS.PENDING);
  const [assigneeId, setAssigneeId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [link, setLink] = useState('');
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockedReason, setBlockedReason] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setClientTaskId(createClientTaskId());
    const validDefaultProject = activeProjects.find((p) => p.id === defaultProjectId);
    setProjectId(validDefaultProject ? validDefaultProject.id : activeProjects[0]?.id || '');
    setTitle('');
    setDescription('');
    setStatus(TASK_STATUS.PENDING);
    const validDefaultPerson = assignablePeople.find((p) => p.id === defaultAssigneeId);
    setAssigneeId(validDefaultPerson ? validDefaultPerson.id : '');
    setDueDate('');
    setLink('');
    setIsBlocked(false);
    setBlockedReason('');
    setSubmitError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // If the user edits fields after a 409 IDEMPOTENCY_MISMATCH, issue a fresh client ID
  const markEdited = () => {
    if (submitError && !submitError.isNetworkError) {
      setClientTaskId(createClientTaskId());
      setSubmitError(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!projectId || !title.trim()) return;

    if (status === TASK_STATUS.IN_PROGRESS && !assigneeId) {
      setSubmitError({
        message: 'Choose an active assignee before creating a card directly in In Progress.',
        isNetworkError: false,
      });
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const payload = {
        id: clientTaskId,
        projectId,
        title: title.trim(),
        description: description.trim(),
        status,
        assigneeId: assigneeId || null,
        dueDate: dueDate || null,
        link: link.trim() || null,
        isBlocked,
        blockedReason: isBlocked && blockedReason.trim() ? blockedReason.trim() : null,
      };

      const result = await tasksApi.create(payload);
      onCreated(result.task, result.created);
      onClose();
    } catch (err) {
      setSubmitError(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title="New Task"
      subtitle="New tasks default to Pending so the team can triage or assign immediately."
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="task-create-form"
            disabled={isSubmitting || activeProjects.length === 0 || !title.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50"
          >
            {submitError?.isNetworkError ? (
              <>
                <RotateCw className="h-3.5 w-3.5" />
                {isSubmitting ? 'Retrying…' : 'Retry Save (Idempotent)'}
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                {isSubmitting ? 'Creating…' : 'Create Task'}
              </>
            )}
          </button>
        </>
      }
    >
      {activeProjects.length === 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          No active projects exist yet. Ask an Admin to create or restore a project before adding tasks.
        </div>
      ) : (
        <form id="task-create-form" onSubmit={handleSubmit} className="space-y-4">
          {submitError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div>
                <p className="font-semibold">
                  {submitError.isNetworkError ? 'Save interrupted' : 'Could not create task'}
                </p>
                <p className="mt-0.5">{submitError.message}</p>
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="new-task-project"
                className="block text-xs font-semibold text-slate-700"
              >
                Project <span className="text-rose-600">*</span>
              </label>
              <select
                id="new-task-project"
                value={projectId}
                onChange={(e) => {
                  markEdited();
                  setProjectId(e.target.value);
                }}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500"
              >
                {activeProjects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.title} ({proj.area})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="new-task-status"
                className="block text-xs font-semibold text-slate-700"
              >
                Initial Stage
              </label>
              <select
                id="new-task-status"
                value={status}
                onChange={(e) => {
                  markEdited();
                  setStatus(e.target.value);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500"
              >
                {TASK_STATUS_LIST.map((st) => (
                  <option key={st} value={st}>
                    {TASK_STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="new-task-title"
              className="block text-xs font-semibold text-slate-700"
            >
              Title <span className="text-rose-600">*</span>
            </label>
            <input
              id="new-task-title"
              type="text"
              maxLength={LIMITS.TASK_TITLE_MAX}
              value={title}
              onChange={(e) => {
                markEdited();
                setTitle(e.target.value);
              }}
              placeholder="Task title"
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500"
            />
          </div>

          <div>
            <label
              htmlFor="new-task-description"
              className="block text-xs font-semibold text-slate-700"
            >
              Description &amp; Notes
            </label>
            <textarea
              id="new-task-description"
              rows={3}
              maxLength={LIMITS.TASK_DESCRIPTION_MAX}
              value={description}
              onChange={(e) => {
                markEdited();
                setDescription(e.target.value);
              }}
              placeholder="Scope, acceptance details, or context for the owner…"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="new-task-assignee"
                className="block text-xs font-semibold text-slate-700"
              >
                Owner {status === TASK_STATUS.IN_PROGRESS ? <span className="text-rose-600">*</span> : null}
              </label>
              <select
                id="new-task-assignee"
                value={assigneeId}
                onChange={(e) => {
                  markEdited();
                  setAssigneeId(e.target.value);
                }}
                required={status === TASK_STATUS.IN_PROGRESS}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500"
              >
                <option value="">Unassigned (Triage in Pending)</option>
                {assignablePeople.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.displayName} ({person.email})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="new-task-due"
                className="block text-xs font-semibold text-slate-700"
              >
                Due Date
              </label>
              <input
                id="new-task-due"
                type="date"
                value={dueDate}
                onChange={(e) => {
                  markEdited();
                  setDueDate(e.target.value);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="new-task-link"
              className="block text-xs font-semibold text-slate-700"
            >
              Reference / Deliverable Link (optional)
            </label>
            <input
              id="new-task-link"
              type="url"
              maxLength={LIMITS.TASK_LINK_MAX}
              value={link}
              onChange={(e) => {
                markEdited();
                setLink(e.target.value);
              }}
              placeholder="https://figma.com/... or https://docs.google.com/..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500"
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
              <input
                type="checkbox"
                checked={isBlocked}
                onChange={(e) => {
                  markEdited();
                  setIsBlocked(e.target.checked);
                }}
                className="h-3.5 w-3.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              Flag task as blocked
            </label>

            {isBlocked ? (
              <input
                type="text"
                maxLength={LIMITS.TASK_BLOCKED_REASON_MAX}
                value={blockedReason}
                onChange={(e) => {
                  markEdited();
                  setBlockedReason(e.target.value);
                }}
                placeholder="What is blocking progress? (e.g., Waiting on client ad account access)"
                className="mt-2 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            ) : null}
          </div>
        </form>
      )}
    </Modal>
  );
}
