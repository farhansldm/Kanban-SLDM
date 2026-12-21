import React from 'react';

const AREA_STYLES = Object.freeze({
  Websites: 'bg-sky-50 text-sky-800 ring-sky-200',
  Marketing: 'bg-violet-50 text-violet-800 ring-violet-200',
  Internal: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
});

const STATUS_STYLES = Object.freeze({
  pending: 'bg-slate-100 text-slate-700 ring-slate-200',
  in_progress: 'bg-blue-50 text-blue-800 ring-blue-200',
  done: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
});

const PERSON_STATUS_STYLES = Object.freeze({
  active: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  pending: 'bg-amber-50 text-amber-800 ring-amber-200',
  inactive: 'bg-slate-100 text-slate-600 ring-slate-300',
});

export function AreaBadge({ area, className = '' }) {
  const tone = AREA_STYLES[area] || 'bg-slate-100 text-slate-700 ring-slate-200';
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tone} ${className}`}
    >
      {area}
    </span>
  );
}

export function LabelPill({ label, active = false, onClick }) {
  const base =
    'inline-flex min-h-6 min-w-6 items-center rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors';
  const tone = active
    ? 'bg-blue-600 text-white'
    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80';

  if (typeof onClick === 'function') {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${base} ${tone}`}
        title={`Filter by label: ${label}`}
      >
        {label}
      </button>
    );
  }

  return (
    <span className={`${base} bg-slate-100 text-slate-600`}>
      {label}
    </span>
  );
}

export function TaskStatusBadge({ status }) {
  const labels = {
    pending: 'Pending',
    in_progress: 'In Progress',
    done: 'Done',
  };
  const tone = STATUS_STYLES[status] || STATUS_STYLES.pending;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tone}`}
    >
      {labels[status] || status}
    </span>
  );
}

export function PersonStatusBadge({ status }) {
  const labels = {
    active: 'Active',
    pending: 'Pending Invite',
    inactive: 'Inactive',
  };
  const tone = PERSON_STATUS_STYLES[status] || PERSON_STATUS_STYLES.inactive;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tone}`}
    >
      {labels[status] || status}
    </span>
  );
}

export function RoleBadge({ role }) {
  const isAdmin = role === 'admin';
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        isAdmin
          ? 'bg-slate-900 text-white ring-slate-900'
          : 'bg-white text-slate-700 ring-slate-300'
      }`}
    >
      {isAdmin ? 'Admin' : 'Member'}
    </span>
  );
}
