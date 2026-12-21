import { useDirectory } from '../ui/useDirectory.jsx';
import React, { useState } from 'react';
import {
  Archive,
  ArrowRight,
  Edit3,
  FolderPlus,
  RotateCcw,
} from 'lucide-react';
import { WORK_AREAS } from '../../../shared/constants.js';
import { AreaBadge, LabelPill } from '../ui/Badge.jsx';

export function ProjectDirectory({
  projects = [],
  isAdmin = false,
  busyProjectId = null,
  onOpenProjectBoard,
  onCreateProject,
  onEditProject,
  onArchiveProject,
  onRestoreProject,
}) {
  const [tab, setTab] = useState('active'); // 'active' | 'archived'
  const [areaFilter, setAreaFilter] = useState('');

  const activeList = projects.filter((p) => !p.isArchived);
  const archivedList = projects.filter((p) => p.isArchived);
  const baseList = tab === 'archived' ? archivedList : activeList;
  const filtered = areaFilter
    ? baseList.filter((p) => p.area === areaFilter)
    : baseList;
  const { controls, rows: visibleProjects } = useDirectory(filtered, tab + areaFilter, 'projects',
    project => [project.title, project.description, ...project.labels].join(' '));

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Projects</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Projects group cards by work area and carry platform or marketing channel labels.
          </p>
        </div>

        {isAdmin ? (
          <button
            type="button"
            onClick={onCreateProject}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500"
          >
            <FolderPlus className="h-4 w-4" />
            New Project
          </button>
        ) : null}
      </div>

      {/* Tabs & Area Filter */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'active'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Active ({activeList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('archived')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'archived'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Archived ({archivedList.length})
          </button>
        </div>

        <select
          aria-label="Filter projects by work area"
          value={areaFilter}
          onChange={(e) => setAreaFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
        >
          <option value="">All Work Areas</option>
          {WORK_AREAS.map((area) => (
            <option key={area} value={area}>
              {area}
            </option>
          ))}
        </select>
      </div>

      {controls}
      {visibleProjects.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-xs font-medium text-slate-600">
            {tab === 'archived'
              ? 'No archived projects match this filter.'
              : 'No active projects match this filter.'}
          </p>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {visibleProjects.map((project) => {
            const isBusy = busyProjectId === project.id;
            const counts = project.taskCounts || {
              pending: 0,
              inProgress: 0,
              done: 0,
              total: 0,
            };

            return (
              <div
                key={project.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-card"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AreaBadge area={project.area} />
                      {project.isArchived ? (
                        <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                          Archived · Read-only
                        </span>
                      ) : null}
                    </div>

                    {isAdmin ? (
                      <div className="flex items-center gap-1">
                        {!project.isArchived ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onEditProject(project)}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              title="Edit project"
                              aria-label={`Edit ${project.title}`}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onArchiveProject(project)}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-700"
                              title="Archive project"
                              aria-label={`Archive ${project.title}`}
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onRestoreProject(project)}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Restore
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>

                  <h2 className="mt-2.5 text-sm font-semibold text-slate-900">
                    {project.title}
                  </h2>

                  {project.description ? (
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {project.description}
                    </p>
                  ) : null}

                  {project.labels?.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {project.labels.map((lbl) => (
                        <LabelPill key={lbl} label={lbl} />
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-3 text-[11px] text-slate-500">
                    <span>
                      Pending: <strong className="text-slate-800">{counts.pending}</strong>
                    </span>
                    <span>
                      In Progress:{' '}
                      <strong className="text-blue-700">{counts.inProgress}</strong>
                    </span>
                    <span>
                      Done: <strong className="text-emerald-700">{counts.done}</strong>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenProjectBoard(project.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800"
                  >
                    {project.isArchived ? 'Open Read-Only' : 'Open Board'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
