import React, { useEffect, useState } from 'react';
import { UserCheck } from 'lucide-react';
import { Modal } from '../ui/Modal.jsx';

/**
 * Blueprint Section 2 rule:
 * "In Progress requires an active assignee... If a move into In Progress needs
 *  an assignee, ask for one in the same action."
 */
export function AssignToStartModal({
  task,
  assignablePeople = [],
  currentUserId,
  isSubmitting = false,
  error = null,
  onCancel,
  onConfirmAssignAndStart,
}) {
  const [selectedAssigneeId, setSelectedAssigneeId] = useState('');

  useEffect(() => {
    if (!task) return;
    const defaultSelf = assignablePeople.find((p) => p.id === currentUserId);
    if (defaultSelf) {
      setSelectedAssigneeId(defaultSelf.id);
    } else if (assignablePeople.length > 0) {
      setSelectedAssigneeId(assignablePeople[0].id);
    } else {
      setSelectedAssigneeId('');
    }
  }, [task, assignablePeople, currentUserId]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!task || !selectedAssigneeId) return;
    onConfirmAssignAndStart(task, selectedAssigneeId);
  };

  return (
    <Modal
      isOpen={Boolean(task)}
      onClose={onCancel}
      size="sm"
      title="Assign owner to start work"
      subtitle="Moving a card into In Progress requires an active owner."
      footer={
        <>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="assign-to-start-form"
            disabled={isSubmitting || !selectedAssigneeId}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <UserCheck className="h-3.5 w-3.5" />
            {isSubmitting ? 'Starting…' : 'Assign & Move to In Progress'}
          </button>
        </>
      }
    >
      {task ? (
        <form id="assign-to-start-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <p className="text-[11px] font-medium text-slate-500">
              {task.projectTitle} · {task.projectArea}
            </p>
            <p className="mt-0.5 text-xs font-semibold text-slate-900">{task.title}</p>
          </div>

          <div>
            <label
              htmlFor="assign-start-select"
              className="block text-xs font-semibold text-slate-700"
            >
              Active owner
            </label>
            <select
              id="assign-start-select"
              value={selectedAssigneeId}
              onChange={(e) => setSelectedAssigneeId(e.target.value)}
              required
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500"
            >
              <option value="" disabled>
                Choose an active teammate…
              </option>
              {assignablePeople.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.displayName} ({person.email})
                  {person.id === currentUserId ? ' — You' : ''}
                </option>
              ))}
            </select>
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
            >
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </Modal>
  );
}
