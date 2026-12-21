import { useDirectory } from '../components/ui/useDirectory.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import React, { useMemo, useState } from 'react';
import { RotateCcw, Shield, UserPlus, UserX } from 'lucide-react';
import { PERSON_ROLES, PERSON_STATUS } from '../../shared/constants.js';
import { apiRequest, peopleApi } from '../lib/api-client.js';
import { formatTimestamp, getInitials } from '../lib/dates.js';
import { InviteStaffModal } from '../components/people/InviteStaffModal.jsx';
import { OffboardStaffModal } from '../components/people/OffboardStaffModal.jsx';
import { PersonStatusBadge, RoleBadge } from '../components/ui/Badge.jsx';

export function PeoplePage({
  currentUser,
  isAdmin = false,
  people = [],
  assignablePeople = [],
  onWorkspaceMutated,
  onPushToast,
}) {
  const [statusTab, setStatusTab] = useState('all');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [inviteError, setInviteError] = useState(null);
  const [createdInviteResult, setCreatedInviteResult] = useState(null);

  const [offboardTarget, setOffboardTarget] = useState(null);
  const [offboardSubmitting, setOffboardSubmitting] = useState(false);
  const [offboardError, setOffboardError] = useState(null);

  const [busyPersonId, setBusyPersonId] = useState(null);

  const activeAdminCount = useMemo(
    () =>
      people.filter(
        (p) => p.status === PERSON_STATUS.ACTIVE && p.role === PERSON_ROLES.ADMIN
      ).length,
    [people]
  );

  const counts = useMemo(
    () => ({
      all: people.length,
      active: people.filter((p) => p.status === PERSON_STATUS.ACTIVE).length,
      pending: people.filter((p) => p.status === PERSON_STATUS.PENDING).length,
      inactive: people.filter((p) => p.status === PERSON_STATUS.INACTIVE).length,
    }),
    [people]
  );

  const visiblePeople = useMemo(() => {
    if (statusTab === 'all') return people;
    return people.filter((p) => p.status === statusTab);
  }, [people, statusTab]);

  const { controls, rows } = useDirectory(visiblePeople, statusTab, 'people',
    person => person.displayName + ' ' + person.email);
  const [editing, setEditing] = useState(null);
  const saveName = async event => {
    event.preventDefault();
    const displayName = new FormData(event.currentTarget).get('displayName').trim();
    if (!displayName || busyPersonId) return;
    setBusyPersonId(editing.id);
    try {
      await peopleApi.update(editing.id, { displayName, expectedUpdatedAt: editing.updatedAt });
      setEditing(null);
      await onWorkspaceMutated();
      onPushToast({ tone: 'success', message: 'Display name updated.' });
    } catch (err) {
      onPushToast({ tone: 'error', message: err.message });
    } finally {
      setBusyPersonId(null);
    }
  };

  const handleOpenInvite = () => {
    setInviteError(null);
    setCreatedInviteResult(null);
    setInviteOpen(true);
  };

  const handleSubmitInvite = async (payload) => {
    setInviteSubmitting(true);
    setInviteError(null);
    try {
      const result = await peopleApi.invite(payload);
      setCreatedInviteResult(result);
      await onWorkspaceMutated();
      onPushToast({
        tone: 'success',
        message: `Added pending invitation for ${result.person.email}.`,
      });
    } catch (err) {
      setInviteError(err.message || 'Unable to add staff member.');
    } finally {
      setInviteSubmitting(false);
    }
  };

  const issueCode = async person => {
    if (!window.confirm('Issue a private code for ' + person.email + '? Any earlier code will stop working.')) return;
    setBusyPersonId(person.id);
    try {
      const result = await apiRequest('/api/people/' + encodeURIComponent(person.id) + '/password-code', { method: 'POST' });
      setCreatedInviteResult({ ...result, person });
      setInviteOpen(true);
    } catch (err) {
      onPushToast({ tone: 'error', message: err.message });
    } finally { setBusyPersonId(null); }
  };

  const handleRoleChange = async (person, nextRole) => {
    if (person.role === nextRole) return;
    setBusyPersonId(person.id);
    try {
      await peopleApi.update(person.id, { expectedUpdatedAt: person.updatedAt, role: nextRole });
      await onWorkspaceMutated();
      onPushToast({
        tone: 'success',
        message: `Updated ${person.displayName}'s role to ${nextRole}.`,
      });
    } catch (err) {
      onPushToast({
        tone: 'error',
        title: 'Could not change role',
        message: err.message,
      });
    } finally {
      setBusyPersonId(null);
    }
  };

  const handleReactivate = async (person) => {
    setBusyPersonId(person.id);
    try {
      const result = await peopleApi.update(person.id, { expectedUpdatedAt: person.updatedAt, status: PERSON_STATUS.ACTIVE });
      await onWorkspaceMutated();
      onPushToast({
        tone: 'success',
        message:
          result.person.status === PERSON_STATUS.PENDING
            ? `Restored invitation for ${person.displayName} (Pending first sign-in).`
            : `Reactivated ${person.displayName}.`,
      });
    } catch (err) {
      onPushToast({
        tone: 'error',
        title: 'Could not reactivate account',
        message: err.message,
      });
    } finally {
      setBusyPersonId(null);
    }
  };

  const handleConfirmDeactivate = async (personId, payload) => {
    setOffboardSubmitting(true);
    setOffboardError(null);
    try {
      await peopleApi.update(personId, { ...payload, expectedUpdatedAt: offboardTarget.updatedAt });
      setOffboardTarget(null);
      await onWorkspaceMutated();
      onPushToast({
        tone: 'success',
        message: 'Account deactivated and open sessions revoked.',
      });
    } catch (err) {
      setOffboardError(err.message || 'Unable to deactivate account.');
    } finally {
      setOffboardSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">People &amp; Access</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Active teammates appear in assignee pickers. At least one active Admin is
            protected at all times.
          </p>
        </div>

        {isAdmin ? (
          <button
            type="button"
            onClick={handleOpenInvite}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500"
          >
            <UserPlus className="h-4 w-4" />
            Add Staff Member
          </button>
        ) : null}
      </div>

      {/* Filter Tabs */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
          {[
            { id: 'all', label: `All (${counts.all})` },
            { id: 'active', label: `Active (${counts.active})` },
            { id: 'pending', label: `Pending (${counts.pending})` },
            { id: 'inactive', label: `Inactive (${counts.inactive})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusTab(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Shield className="h-3.5 w-3.5 text-slate-400" />
          <span>
            Active Admins: <strong className="text-slate-800">{activeAdminCount}</strong>
          </span>
        </div>
      </div>

      {controls}
      {isAdmin && editing && (
        <Modal isOpen title="Edit display name" onClose={() => !busyPersonId && setEditing(null)}>
          <form onSubmit={saveName} className="space-y-4">
            <label className="block text-sm">Display name
              <input name="displayName" className="mt-2 block w-full rounded-lg border p-2"
                required maxLength={120} pattern=".*\S.*" defaultValue={editing.displayName} />
            </label>
            <button type="submit" disabled={Boolean(busyPersonId)} className="rounded-lg bg-blue-700 px-4 py-2 text-sm text-white">Save name</button>
          </form>
        </Modal>
      )}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Teammate</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Assigned Work</th>
                {isAdmin ? <th className="px-4 py-3 text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((person) => {
                const isSelf = currentUser?.id === person.id;
                const isSoleActiveAdmin =
                  person.status === PERSON_STATUS.ACTIVE &&
                  person.role === PERSON_ROLES.ADMIN &&
                  activeAdminCount <= 1;
                const isBusy = busyPersonId === person.id;
                const tc = person.taskCounts || {
                  pending: 0,
                  inProgress: 0,
                  done: 0,
                  openTotal: 0,
                };

                return (
                  <tr key={person.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                            person.status === PERSON_STATUS.INACTIVE
                              ? 'bg-slate-200 text-slate-700'
                              : 'bg-slate-900 text-white'
                          }`}
                        >
                          {getInitials(person.displayName)}
                        </span>
                        <div>
                          <p className="font-semibold text-slate-900">
                            {person.displayName}
                            {isAdmin && <button type="button" className="ml-2 py-1 text-blue-700"
                              aria-label={'Edit name for ' + person.displayName}
                              onClick={() => setEditing(person)}>Edit name</button>}
                            {isSelf ? (
                              <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                                You
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-slate-500">{person.email}</p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <PersonStatusBadge status={person.status} />
                      {person.activatedAt && person.status === PERSON_STATUS.ACTIVE ? (
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          Joined {formatTimestamp(person.activatedAt)}
                        </p>
                      ) : null}
                      {person.deactivatedAt && person.status === PERSON_STATUS.INACTIVE ? (
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          Ended {formatTimestamp(person.deactivatedAt)}
                        </p>
                      ) : null}
                    </td>

                    <td className="px-4 py-3">
                      {isAdmin && person.status !== PERSON_STATUS.INACTIVE ? (
                        <select
                          aria-label={`Change role for ${person.displayName}`}
                          value={person.role}
                          disabled={isBusy || isSoleActiveAdmin}
                          title={
                            isSoleActiveAdmin
                              ? 'At least one active Admin must remain'
                              : undefined
                          }
                          onChange={(e) => handleRoleChange(person, e.target.value)}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 disabled:bg-slate-100 disabled:text-slate-500"
                        >
                          <option value="member">Member</option>
                          <option value="admin">Admin</option>
                        </select>
                      ) : (
                        <RoleBadge role={person.role} />
                      )}
                    </td>

                    <td className="px-4 py-3 text-slate-600">
                      <span>
                        Open: <strong className="text-slate-900">{tc.openTotal}</strong>
                      </span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span>
                        In Progress:{' '}
                        <strong className="text-blue-700">{tc.inProgress}</strong>
                      </span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span>
                        Done: <strong className="text-emerald-700">{tc.done}</strong>
                      </span>
                    </td>

                    {isAdmin ? (
                      <td className="px-4 py-3 text-right">
                        {currentUser?.passwordMode && !isSelf && person.status !== PERSON_STATUS.INACTIVE &&
                          <button type="button" disabled={isBusy} onClick={() => issueCode(person)}
                            className="mr-2 rounded border px-2 py-1 text-blue-700">Issue code</button>}
                        {person.status !== PERSON_STATUS.INACTIVE ? (
                          <button
                            type="button"
                            disabled={isBusy || isSoleActiveAdmin}
                            title={
                              isSoleActiveAdmin
                                ? 'Promote another active teammate to Admin before deactivating the last Admin'
                                : 'Deactivate workspace access'
                            }
                            onClick={() => {
                              setOffboardError(null);
                              setOffboardTarget(person);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:border-rose-200 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <UserX className="h-3.5 w-3.5" />
                            Deactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleReactivate(person)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reactivate
                          </button>
                        )}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Staff Member Modal */}
      <InviteStaffModal
        isOpen={inviteOpen}
        isSubmitting={inviteSubmitting}
        error={inviteError}
        createdInviteResult={createdInviteResult}
        onClose={() => { setInviteOpen(false); setCreatedInviteResult(null); }}
        onSubmitInvite={handleSubmitInvite}
      />

      {/* Guided Offboarding & Open-Task Triage Modal */}
      <OffboardStaffModal
        person={offboardTarget}
        assignablePeople={assignablePeople}
        isSubmitting={offboardSubmitting}
        error={offboardError}
        onClose={() => setOffboardTarget(null)}
        onConfirmDeactivate={handleConfirmDeactivate}
      />
    </div>
  );
}
