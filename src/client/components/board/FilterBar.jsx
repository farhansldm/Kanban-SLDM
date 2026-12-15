import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  Clock,
  Plus,
  RefreshCw,
  Search,
  UserMinus,
  X,
} from 'lucide-react';
import {
  BOARD_VIEWS,
  LIMITS,
  TRIAGE_FILTERS,
  WORK_AREAS,
} from '../../../shared/constants.js';
import { hasActiveBoardFilters } from '../../lib/url-state.js';
import { AreaBadge } from '../ui/Badge.jsx';

export function FilterBar({
  filters,
  activeProject,
  projects = [],
  availableLabels = [],
  assignablePeople = [],
  triageSummary = { unassigned: 0, stale: 0, overdue: 0, blocked: 0 },
  isRefreshing = false,
  searchInputRef,
  onUpdateFilters,
  onResetFilters,
  onRefresh,
  onOpenNewTask,
}) {
  const [searchText, setSearchText] = useState(filters.q);
  useEffect(() => { setSearchText(filters.q); }, [filters.q]);
  useEffect(() => {
    if (searchText.trim() === filters.q) return undefined;
    const timer = window.setTimeout(() => {
      onUpdateFilters({ q: searchText.trim() }, { replace: true });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchText, filters.q, onUpdateFilters]);

  const activeFilterFlag = hasActiveBoardFilters(filters);
  const selectableProjects = projects.filter(
    (p) => !p.isArchived || p.id === filters.projectId
  );

  const toggleTriage = (chipValue) => {
    onUpdateFilters({
      triage: filters.triage === chipValue ? '' : chipValue,
    });
  };

  const canCreateInCurrentContext = !activeProject || !activeProject.isArchived;

  return (
    <div className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
      {/* Top Row: Context Heading + Primary View Toggle + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Segmented View Toggle: All Work vs My Tasks */}
          <div
            role="group"
            aria-label="Board scope"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
          >
            <button
              type="button"
              onClick={() => onUpdateFilters({ view: BOARD_VIEWS.ALL })}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                filters.view === BOARD_VIEWS.ALL
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Work
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateFilters({ view: BOARD_VIEWS.MINE, assigneeId: '' })
              }
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                filters.view === BOARD_VIEWS.MINE
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Tasks
            </button>
          </div>

          {activeProject ? (
            <div className="flex items-center gap-2">
              <span className="text-slate-300">/</span>
              <span className="text-sm font-semibold text-slate-900">
                {activeProject.title}
              </span>
              <AreaBadge area={activeProject.area} />
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
            title="Refresh board (R)"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-blue-600' : ''}`}
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {canCreateInCurrentContext ? (
            <button
              type="button"
              onClick={onOpenNewTask}
              className="hidden items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-500 lg:inline-flex"
            >
              <Plus className="h-3.5 w-3.5" />
              New Task
            </button>
          ) : null}
        </div>
      </div>

      {/* Second Row: Structured Filters + Search */}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
        {/* Search Input */}
        <div className="relative min-w-[200px] flex-1 lg:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchText}
            maxLength={120}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search cards or projects ( / )"
            aria-label="Search cards or projects"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white"
          />
        </div>

        {/* Work Area Filter */}
        <select
          aria-label="Filter by work area"
          value={filters.area}
          onChange={(e) =>
            onUpdateFilters({
              area: e.target.value,
              // Clear project if it belongs to a different work area
              ...(e.target.value &&
              activeProject &&
              activeProject.area !== e.target.value
                ? { projectId: '' }
                : {}),
            })
          }
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300"
        >
          <option value="">All Areas</option>
          {WORK_AREAS.map((area) => (
            <option key={area} value={area}>
              {area}
            </option>
          ))}
        </select>

        {/* Project Filter */}
        <select
          aria-label="Filter by project"
          value={filters.projectId}
          onChange={(e) => onUpdateFilters({ projectId: e.target.value })}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300"
        >
          <option value="">All Active Projects</option>
          {selectableProjects.map((proj) => (
            <option key={proj.id} value={proj.id}>
              {proj.title} ({proj.area}
              {proj.isArchived ? ' · Archived' : ''})
            </option>
          ))}
        </select>

        {/* Platform / Channel Label Filter */}
        <select
          aria-label="Filter by platform or channel label"
          value={filters.label}
          onChange={(e) => onUpdateFilters({ label: e.target.value })}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300"
        >
          <option value="">All Labels</option>
          {availableLabels.map((lbl) => (
            <option key={lbl} value={lbl}>
              {lbl}
            </option>
          ))}
        </select>

        {/* Assignee Filter (Available on All Work view) */}
        {filters.view === BOARD_VIEWS.ALL ? (
          <select
            aria-label="Filter by assignee"
            value={filters.assigneeId}
            onChange={(e) => onUpdateFilters({ assigneeId: e.target.value })}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300"
          >
            <option value="">Any Assignee</option>
            <option value="unassigned">Unassigned</option>
            {assignablePeople.map((person) => (
              <option key={person.id} value={person.id}>
                {person.displayName}
              </option>
            ))}
          </select>
        ) : null}

        {/* Done Column Window Filter */}
        <select
          aria-label="Completed tasks window"
          value={filters.doneWindowDays}
          onChange={(e) => onUpdateFilters({ doneWindowDays: e.target.value })}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300"
          title="Controls how far back the Done column loads completed work"
        >
          <option value="14">Done: Last 14 days</option>
          <option value="30">Done: Last 30 days</option>
          <option value="all">Done: All time</option>
        </select>

        {activeFilterFlag ? (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200"
          >
            <X className="h-3.5 w-3.5" />
            Clear filters
          </button>
        ) : null}
      </div>

      {/* Third Row: Pilot Triage Quick-Filter Chips */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-medium text-slate-600">Triage:</span>

        <button
          type="button"
          onClick={() => toggleTriage(TRIAGE_FILTERS.UNASSIGNED)}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
            filters.triage === TRIAGE_FILTERS.UNASSIGNED
              ? 'bg-slate-900 text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <UserMinus className="h-3 w-3" />
          Unassigned intake
          <span className="rounded-full bg-black/10 px-1.5 py-0.2 text-[10px]">
            {triageSummary.unassigned}
          </span>
        </button>

        <button
          type="button"
          onClick={() => toggleTriage(TRIAGE_FILTERS.STALE)}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
            filters.triage === TRIAGE_FILTERS.STALE
              ? 'bg-amber-600 text-white'
              : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
          }`}
        >
          <Clock className="h-3 w-3" />
          Stale ≥ {LIMITS.STALE_IN_PROGRESS_DAYS}d
          <span className="rounded-full bg-black/10 px-1.5 py-0.2 text-[10px]">
            {triageSummary.stale}
          </span>
        </button>

        <button
          type="button"
          onClick={() => toggleTriage(TRIAGE_FILTERS.OVERDUE)}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
            filters.triage === TRIAGE_FILTERS.OVERDUE
              ? 'bg-rose-600 text-white'
              : 'bg-rose-50 text-rose-800 hover:bg-rose-100'
          }`}
        >
          <Clock className="h-3 w-3" />
          Overdue
          <span className="rounded-full bg-black/10 px-1.5 py-0.2 text-[10px]">
            {triageSummary.overdue}
          </span>
        </button>

        <button
          type="button"
          onClick={() => toggleTriage(TRIAGE_FILTERS.BLOCKED)}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
            filters.triage === TRIAGE_FILTERS.BLOCKED
              ? 'bg-rose-700 text-white'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          <AlertOctagon className="h-3 w-3" />
          Blocked
          <span className="rounded-full bg-black/10 px-1.5 py-0.2 text-[10px]">
            {triageSummary.blocked}
          </span>
        </button>
      </div>
    </div>
  );
}
