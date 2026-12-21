import React, { useEffect, useState } from 'react';
import { AlertTriangle, UserX } from 'lucide-react';
import { OFFBOARD_TASK_ACTIONS } from '../../../shared/constants.js';
import { peopleApi } from '../../lib/api-client.js';
import { AreaBadge, TaskStatusBadge } from '../ui/Badge.jsx';
import { Modal } from '../ui/Modal.jsx';

/**
 * Guided Offboarding Modal:
 * Resolves the "In Progress requires an active assignee" rule cleanly when someone leaves:
 * - Revokes all active sessions immediately
 * - Preserves historical Done task assignments with an `Inactive` marker
 * - Atomically either reassigns open tasks to an active teammate OR returns open
 *   tasks to Pending (unassigned) for team triage.
 */
export function OffboardStaffModal({
  person,
  assignablePeople = [],
  isSubmitting = false,
  error = null,
  onClose,
  onConfirmDeactivate,
}) {
  const [loadFailed, setLoadFailed] = useState(false);
  const [openTasks, setOpenTasks] = useState([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);
  const [action, setAction] = useState(OFFBOARD_TASK_ACTIONS.RETURN_TO_PENDING);
  const [reassignToId, setReassignToId] = useState('');

  const eligibleReplacements = assignablePeople.filter(
    (candidate) => person && candidate.id !== person.id
  );

  useEffect(() => {
    if (!person) return;
    setAction(OFFBOARD_TASK_ACTIONS.RETURN_TO_PENDING);
    setReassignToId(eligibleReplacements[0]?.id || '');

    let cancelled = false;
    setLoadFailed(false);
    setIsLoadingTasks(true);
    peopleApi
      .getOpenTasks(person.id)
      .then((data) => {
        if (!cancelled) {
          setOpenTasks(data.openTasks || []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
          setOpenTasks([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingTasks(false);
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!person || loadFailed || isLoadingTasks) return;

    const payload = { status: 'inactive' };
    if (openTasks.length > 0) {
      payload.openTaskAction = action;
      if (action === OFFBOARD_TASK_ACTIONS.REASSIGN) {
        payload.reassignToId = reassignToId;
      }
    }

    onConfirmDeactivate(person.id, payload);
  };

  return (
    <Modal
      isOpen={Boolean(person)}
      onClose={onClose}
      size="lg"
      title={person ? `Deactivate ${person.displayName}` : 'Deactivate access'}
      subtitle="Deactivated accounts lose workspace access immediately. Completed cards retain their name with an Inactive marker."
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
            form="offboard-staff-form"
            disabled={
              isSubmitting ||
              loadFailed ||
              isLoadingTasks ||
              (openTasks.length > 0 &&
                action === OFFBOARD_TASK_ACTIONS.REASSIGN &&
                !reassignToId)
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            <UserX className="h-3.5 w-3.5" />
            {isSubmitting ? 'Deactivating…' : 'Deactivate Account'}
          </button>
        </>
      }
    >
      {person ? (
        <form id="offboard-staff-form" onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
            >
              {error}
            </p>
          ) : null}

          {loadFailed ? (
            <p role="alert">Could not check assignments. Close and reopen this dialog to retry.</p>
          ) : isLoadingTasks ? (
            <p className="py-4 text-xs text-slate-500">
              Checking open task assignments across active projects…
            </p>
          ) : openTasks.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
              <strong>{person.displayName}</strong> has zero open tasks in active projects.
              Deactivating will revoke any active browser sessions immediately.
            </div>
          ) : (
            <>
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="font-semibold">
                    {person.displayName} owns {openTasks.length} open task
                    {openTasks.length === 1 ? '' : 's'}
                  </p>
                  <p className="mt-0.5 text-amber-900">
                    Choose how to handle their open Pending and In Progress work before
                    revoking access.
                  </p>
                </div>
              </div>

              {/* Open Tasks List */}
              <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                {openTasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{t.title}</p>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <AreaBadge area={t.projectArea} />
                        <span>{t.projectTitle}</span>
                      </div>
                    </div>
                    <TaskStatusBadge status={t.status} />
                  </div>
                ))}
              </div>

              {/* Resolution Strategy */}
              <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="radio"
                    name="offboardAction"
                    value={OFFBOARD_TASK_ACTIONS.RETURN_TO_PENDING}
                    checked={action === OFFBOARD_TASK_ACTIONS.RETURN_TO_PENDING}
                    onChange={() => setAction(OFFBOARD_TASK_ACTIONS.RETURN_TO_PENDING)}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="font-semibold text-slate-900">
                      Return open tasks to Pending (Unassigned)
                    </p>
                    <p className="text-slate-600">
                      Clears ownership and moves any In Progress tasks back to Pending for team
                      triage.
                    </p>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="radio"
                    name="offboardAction"
                    value={OFFBOARD_TASK_ACTIONS.REASSIGN}
                    checked={action === OFFBOARD_TASK_ACTIONS.REASSIGN}
                    disabled={eligibleReplacements.length === 0}
                    onChange={() => setAction(OFFBOARD_TASK_ACTIONS.REASSIGN)}
                    className="mt-0.5"
                  />
                  <div className="flex-1">
                    <p className="font-semibold text-slate-900">
                      Bulk-reassign all open tasks to an active teammate
                    </p>
                    {action === OFFBOARD_TASK_ACTIONS.REASSIGN ? (
                      <select
                        value={reassignToId}
                        onChange={(e) => setReassignToId(e.target.value)}
                        aria-label="Select replacement owner"
                        className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      >
                        {eligibleReplacements.map((rep) => (
                          <option key={rep.id} value={rep.id}>
                            {rep.displayName} ({rep.email})
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                </label>
              </div>
            </>
          )}
        </form>
      ) : null}
    </Modal>
  );
}
