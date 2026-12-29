import React, { useState } from 'react';
import {
  Archive,
  FolderKanban,
  Kanban,
  LogOut,
  Menu,
  Plus,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { BOARD_VIEWS, WORK_AREAS } from '../../../shared/constants.js';
import { getInitials } from '../../lib/dates.js';
import { RoleBadge } from '../ui/Badge.jsx';
import lemonboardLogoDark from '../../assets/lemonboard-logo-dark.png';
import lemonboardIcon from '../../assets/lemonboard-icon.png';

const AREA_DOT_COLORS = Object.freeze({
  Websites: 'bg-sky-500',
  Marketing: 'bg-violet-500',
  Internal: 'bg-emerald-500',
});

export function WorkspaceLayout({
  user,
  pathname,
  currentView,
  currentProjectId,
  projects = [],
  onNavigate,
  onSelectAllWork,
  onSelectMyTasks,
  onSelectProject,
  onOpenNewTask,
  onLogout,
  onChangePassword,
  children,
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const activeProjects = projects.filter((p) => !p.isArchived);
  const archivedProjects = projects.filter((p) => p.isArchived);

  const isBoardRoute = pathname === '/';
  const isProjectsRoute = pathname === '/projects';
  const isPeopleRoute = pathname === '/people';

  const closeMobileAndRun = (fn) => {
    setMobileNavOpen(false);
    fn();
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-slate-900 text-slate-200">
      {/* Workspace Brand Header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3.5">
        <button
          type="button"
          onClick={() => closeMobileAndRun(onSelectAllWork)}
          className="flex flex-col items-start text-left"
        >
          <img
            src={lemonboardLogoDark}
            alt="LemonBoard"
            className="h-7 w-auto object-contain"
          />
          <p className="mt-1.5 text-[11px] leading-none text-slate-300">
            Websites · Marketing · SEO
          </p>
        </button>

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="rounded-md p-1 text-slate-300 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary Quick Action */}
      <div className="px-3 pt-3">
        <button
          type="button"
          onClick={() => closeMobileAndRun(onOpenNewTask)}
          className="flex w-full items-center justify-between rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-500"
        >
          <span className="flex items-center gap-2">
            <Plus className="h-4 w-4" />
            New Task
          </span>
          <kbd className="rounded bg-blue-700/80 px-1.5 py-0.5 font-mono text-[10px] text-blue-100">
            N
          </kbd>
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Workspace navigation" className="scrollbar-thin flex-1 overflow-y-auto px-3 py-3">
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => closeMobileAndRun(onSelectAllWork)}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
              isBoardRoute && currentView === BOARD_VIEWS.ALL && !currentProjectId
                ? 'bg-slate-800 text-white'
                : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Kanban className="h-4 w-4 text-slate-300" />
              All Work
            </span>
          </button>

          <button
            type="button"
            onClick={() => closeMobileAndRun(onSelectMyTasks)}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
              isBoardRoute && currentView === BOARD_VIEWS.MINE
                ? 'bg-slate-800 text-white'
                : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <UserCheck className="h-4 w-4 text-slate-300" />
              My Tasks
            </span>
            <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              M
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => closeMobileAndRun(() => onNavigate('/projects'))}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
              isProjectsRoute
                ? 'bg-slate-800 text-white'
                : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <FolderKanban className="h-4 w-4 text-slate-300" />
              Projects
            </span>
            <span className="text-[11px] text-slate-300">{activeProjects.length}</span>
          </button>

          <button
            type="button"
            onClick={() => closeMobileAndRun(() => onNavigate('/people'))}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
              isPeopleRoute
                ? 'bg-slate-800 text-white'
                : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Users className="h-4 w-4 text-slate-300" />
              People
            </span>
          </button>
        </div>

        {/* Active Projects Grouped by Work Area */}
        <div className="mt-5 space-y-4">
          {WORK_AREAS.map((area) => {
            const areaProjects = activeProjects.filter((p) => p.area === area);
            if (areaProjects.length === 0) return null;
            const dotClass = AREA_DOT_COLORS[area] || 'bg-slate-400';

            return (
              <div key={area}>
                <div className="flex items-center gap-1.5 px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
                  {area}
                </div>
                <div className="space-y-0.5">
                  {areaProjects.map((project) => {
                    const isSelected =
                      isBoardRoute && currentProjectId === project.id;
                    const openCount =
                      (project.taskCounts?.pending || 0) +
                      (project.taskCounts?.inProgress || 0);

                    return (
                      <button
                        key={project.id}
                        type="button"
                        onClick={() =>
                          closeMobileAndRun(() => onSelectProject(project.id))
                        }
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                          isSelected
                            ? 'bg-blue-600/20 font-medium text-blue-200 ring-1 ring-inset ring-blue-500/30'
                            : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                        }`}
                      >
                        <span className="truncate">{project.title}</span>
                        {openCount > 0 ? (
                          <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                            {openCount}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {archivedProjects.length > 0 ? (
            <div>
              <div className="flex items-center gap-1.5 px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                <Archive className="h-3 w-3" />
                Archived (Read-only)
              </div>
              <div className="space-y-0.5">
                {archivedProjects.map((project) => {
                  const isSelected = isBoardRoute && currentProjectId === project.id;
                  return (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() =>
                        closeMobileAndRun(() => onSelectProject(project.id))
                      }
                      className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                        isSelected
                          ? 'bg-amber-500/15 font-medium text-amber-200 ring-1 ring-inset ring-amber-500/30'
                          : 'text-slate-300 hover:bg-slate-800/60 hover:text-slate-200'
                      }`}
                    >
                      <span className="truncate">{project.title}</span>
                      <span className="shrink-0 text-[10px] text-slate-300">
                        Archived
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </nav>

      {/* Signed-In Staff Footer */}
      <div className="border-t border-slate-800 p-3">
        <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-800/70 px-2.5 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-700 text-xs font-semibold text-white">
              {getInitials(user?.displayName)}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-xs font-semibold text-white">
                  {user?.displayName}
                </p>
                <RoleBadge role={user?.role} />
              </div>
              <p className="truncate text-[11px] text-slate-300">{user?.email}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="rounded-md p-1.5 text-slate-300 transition-colors hover:bg-slate-700 hover:text-white"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
        {user?.passwordMode && <button type="button" onClick={onChangePassword}
          className="mt-1 w-full rounded-md py-2 text-xs text-slate-200 hover:bg-slate-800">Change password</button>}
      </div>
    </div>
  );

  return (
    <div className="flex h-full min-h-screen bg-slate-50">
      {/* Desktop Static Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col">
            {renderSidebarContent()}
          </div>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5 lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <img src={lemonboardIcon} alt="" className="h-6 w-6 object-contain" />
            <span className="text-sm font-bold tracking-tight text-slate-900">LemonBoard</span>
          </div>

          <button
            type="button"
            onClick={onOpenNewTask}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
          >
            <Plus className="h-3.5 w-3.5" />
            New Task
          </button>
        </header>

        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
