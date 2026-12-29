import React, { useEffect, useState } from 'react';
import { Check, Copy, UserPlus } from 'lucide-react';
import { PERSON_ROLES } from '../../../shared/constants.js';
import { Modal } from '../ui/Modal.jsx';

/**
 * Blueprint Section 3 Access Model:
 * "An admin adds a work email and shares the board link through an existing channel.
 *  At first verified sign-in, match the email to a pending invitation and bind the
 *  account to the provider's stable identity."
 */
export function InviteStaffModal({
  isOpen,
  isSubmitting = false,
  error = null,
  createdInviteResult = null,
  onClose,
  onSubmitInvite,
}) {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState(PERSON_ROLES.MEMBER);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setEmail('');
    setDisplayName('');
    setRole(PERSON_ROLES.MEMBER);
    setCopied(false);
  }, [isOpen]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    onSubmitInvite({
      email: email.trim().toLowerCase(),
      displayName: displayName.trim(),
      role,
    });
  };

  const handleCopyShareLink = async () => {
    const shareUrl = createdInviteResult?.inviteShareUrl || `${window.location.origin}/login`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (createdInviteResult?.person) {
    const shareUrl = createdInviteResult.inviteShareUrl || `${window.location.origin}/login`;
    return (
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        size="sm"
        title={createdInviteResult.setupCode ? "Set up account access" : "Invitation added"}
        subtitle={createdInviteResult.setupCode ? 'Share this code privately. No email has been sent.' : 'Share the workspace sign-in link with your teammate.'}
        footer={
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Done
          </button>
        }
      >
        <div className="space-y-3 text-xs text-slate-700">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-950">
            <p className="font-semibold">{createdInviteResult.person.displayName}</p>
            <p className="mt-0.5">
              {createdInviteResult.person.email} · Role:{' '}
              <strong className="capitalize">{createdInviteResult.person.role}</strong>
            </p>
          </div>

          {createdInviteResult.setupCode ? <div>
            <label>One-time setup code
              <input readOnly className="my-2 w-full rounded border p-2 font-mono" value={createdInviteResult.setupCode}
                onFocus={event => event.target.select()} />
            </label>
            Use this code within 30 minutes to set a password. A new code replaces the old one.
          </div> : <p className="text-slate-600">
            Their invitation is currently <strong>Pending</strong>. On their first verified
            sign-in, their account will automatically activate and appear in assignee pickers.
          </p>}

          <div>
            <label className="block text-[11px] font-semibold text-slate-600">
              Board Sign-In URL
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
              />
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="sm"
      title="Add Staff Member"
      subtitle="Invite a LemonBoard teammate by work email and choose their workspace role."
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
            form="invite-staff-form"
            disabled={isSubmitting || !email.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <UserPlus className="h-3.5 w-3.5" />
            {isSubmitting ? 'Adding…' : 'Add Invitation'}
          </button>
        </>
      }
    >
      <form id="invite-staff-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
          >
            {error}
          </p>
        ) : null}

        <div>
          <label
            htmlFor="invite-email"
            className="block text-xs font-semibold text-slate-700"
          >
            Work Email <span className="text-rose-600">*</span>
          </label>
          <input
            id="invite-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Work email address"
            required
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500"
          />
        </div>

        <div>
          <label
            htmlFor="invite-name"
            className="block text-xs font-semibold text-slate-700"
          >
            Display Name
          </label>
          <input
            id="invite-name"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Full name"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500"
          />
        </div>

        <div>
          <label
            htmlFor="invite-role"
            className="block text-xs font-semibold text-slate-700"
          >
            Workspace Role
          </label>
          <select
            id="invite-role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500"
          >
            <option value="member">
              Member — Create, edit, assign, and move tasks across active projects
            </option>
            <option value="admin">
              Admin — Manage people, roles, and projects + all Member permissions
            </option>
          </select>
        </div>
      </form>
    </Modal>
  );
}
