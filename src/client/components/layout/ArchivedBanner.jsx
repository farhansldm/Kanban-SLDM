import React from 'react';
import { Archive, RotateCcw } from 'lucide-react';
import { formatTimestamp } from '../../lib/dates.js';

/**
 * Blueprint Section 3 requirement:
 * "An archived project opens read-only until restored."
 */
export function ArchivedBanner({ project, isAdmin, isRestoring, onRestore }) {
  if (!project || !project.isArchived) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 sm:px-6"
    >
      <div className="flex items-center gap-2">
        <Archive className="h-4 w-4 shrink-0 text-amber-700" />
        <p>
          <span className="font-semibold">{project.title}</span> is archived
          {project.archivedAt ? ` (${formatTimestamp(project.archivedAt)})` : ''} and open in{' '}
          <span className="font-semibold">read-only mode</span>. Cards and history remain
          inspectable, and editing is disabled until restored.
        </p>
      </div>

      {isAdmin && typeof onRestore === 'function' ? (
        <button
          type="button"
          disabled={isRestoring}
          onClick={() => onRestore(project)}
          className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 shadow-sm transition-colors hover:bg-amber-100 disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {isRestoring ? 'Restoring…' : 'Restore Project'}
        </button>
      ) : null}
    </div>
  );
}
