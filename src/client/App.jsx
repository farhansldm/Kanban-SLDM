import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BOARD_VIEWS } from '../shared/constants.js';
import { peopleApi, projectsApi } from './lib/api-client.js';
import {
  DEFAULT_BOARD_FILTERS,
  parseBoardFiltersFromSearch,
  serializeBoardFiltersToSearch,
} from './lib/url-state.js';
import { useRouter } from './hooks/useRouter.js';
import { SessionProvider, useSession } from './hooks/useSession.jsx';
import { WorkspaceLayout } from './components/layout/WorkspaceLayout.jsx';
import { ToastRegion } from './components/ui/ToastRegion.jsx';
import { PasswordForm } from './components/ui/PasswordForm.jsx';
import { Modal } from './components/ui/Modal.jsx';
import { LoginPage } from './pages/LoginPage.jsx';

const BoardPage = React.lazy(() => import('./pages/BoardPage.jsx')
  .then(module => ({ default: module.BoardPage })));
const ProjectsPage = React.lazy(() => import('./pages/ProjectsPage.jsx')
  .then(module => ({ default: module.ProjectsPage })));
const PeoplePage = React.lazy(() => import('./pages/PeoplePage.jsx')
  .then(module => ({ default: module.PeoplePage })));
const TaskCreateModal = React.lazy(() => import('./components/tasks/TaskCreateModal.jsx')
  .then(module => ({ default: module.TaskCreateModal })));

function WorkspaceShell({ toasts, pushToast, dismissToast }) {
  const { pathname, search, searchParams, navigate } = useRouter();
  const {
    user: sessionUser,
    isLoading: isSessionLoading,
    isAuthenticated,
    sessionNotice,
    clearSessionNotice,
    loginWithDevAccount,
    logout,
  } = useSession();

  const [changing, setChanging] = useState(false);
  const [projects, setProjects] = useState([]);
  const [availableLabels, setAvailableLabels] = useState([]);
  const [people, setPeople] = useState([]);
  // The refreshed directory reflects profile and role edits made since sign-in.
  const user = useMemo(() => {
    const profile = people.find(person => person.id === sessionUser?.id);
    return profile ? { ...sessionUser, displayName: profile.displayName, role: profile.role } : sessionUser;
  }, [people, sessionUser]);
  const isAdmin = user?.role === 'admin';
  const [assignablePeople, setAssignablePeople] = useState([]);
  const [isNewTaskOpen, setIsNewTaskOpen] = useState(false);
  const [boardReloadToken, setBoardReloadToken] = useState(0);

  const boardFilters = useMemo(
    () => parseBoardFiltersFromSearch(searchParams),
    [searchParams]
  );

  const directoryRequest = React.useRef(0);
  const refreshWorkspaceDirectory = useCallback(async () => {
    if (!isAuthenticated) return;
    const request = ++directoryRequest.current;
    try {
      const [projData, peopleData] = await Promise.all([
        projectsApi.list(true),
        peopleApi.list(),
      ]);
      if (request !== directoryRequest.current) return;
      setProjects(projData.projects || []);
      setAvailableLabels(projData.availableLabels || []);
      setPeople(peopleData.people || []);
      setAssignablePeople(peopleData.assignablePeople || []);
    } catch {
      if (request === directoryRequest.current) {
        pushToast({ tone: 'error', message: 'The workspace directory could not be refreshed. Reload to retry.' });
      }
    }
  }, [isAuthenticated, pushToast]);

  useEffect(() => {
    if (isAuthenticated) {
      refreshWorkspaceDirectory();
    } else {
      directoryRequest.current++;
      setIsNewTaskOpen(false);
      setProjects([]);
      setAvailableLabels([]);
      setPeople([]);
      setAssignablePeople([]);
    }
  }, [isAuthenticated, refreshWorkspaceDirectory]);

  // Redirect authenticated users away from /login back to the board
  useEffect(() => {
    if (!isSessionLoading && isAuthenticated && pathname === '/login') {
      navigate('/', { replace: true });
    }
  }, [isSessionLoading, isAuthenticated, pathname, navigate]);

  const updateBoardFilters = useCallback(
    (partial, options = {}) => {
      const merged = {
        ...boardFilters,
        ...partial,
      };
      const nextSearch = serializeBoardFiltersToSearch(merged);
      navigate(`/${nextSearch}`, { replace: Boolean(options.replace) });
    },
    [boardFilters, navigate]
  );

  const resetBoardFilters = useCallback(() => {
    const preservedView = boardFilters.view;
    const nextSearch = serializeBoardFiltersToSearch({
      ...DEFAULT_BOARD_FILTERS,
      view: preservedView,
    });
    navigate(`/${nextSearch}`);
  }, [boardFilters.view, navigate]);

  if (isSessionLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2.5 text-xs font-medium text-slate-500">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600" />
          Loading SLDM Kanban…
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const returnTo =
      pathname !== '/login' ? `${pathname}${search}` : '/';

    return (
      <>
        <LoginPage
          searchParams={searchParams}
          returnTo={returnTo}
          sessionNotice={sessionNotice}
          onClearSessionNotice={clearSessionNotice}
          onDevLoginSuccess={async (email) => {
            await loginWithDevAccount(email);
            navigate(returnTo.startsWith('/login') ? '/' : returnTo, {
              replace: true,
            });
          }}
        />
        <ToastRegion toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const handleSelectAllWork = () => {
    navigate('/');
  };

  const handleSelectMyTasks = () => {
    const qs = serializeBoardFiltersToSearch({
      ...DEFAULT_BOARD_FILTERS,
      view: BOARD_VIEWS.MINE,
    });
    navigate(`/${qs}`);
  };

  const handleSelectProject = (projectId) => {
    const qs = serializeBoardFiltersToSearch({
      ...DEFAULT_BOARD_FILTERS,
      view: BOARD_VIEWS.ALL,
      projectId,
    });
    navigate(`/${qs}`);
  };

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch {
      pushToast({ tone: 'error', message: 'Sign-out was not confirmed. Please retry before leaving this device.' });
    }
  };

  let pageContent;
  if (pathname === '/projects') {
    pageContent = (
      <ProjectsPage
        projects={projects}
        isAdmin={isAdmin}
        onOpenProjectBoard={handleSelectProject}
        onWorkspaceMutated={refreshWorkspaceDirectory}
        onPushToast={pushToast}
      />
    );
  } else if (pathname === '/people') {
    pageContent = (
      <PeoplePage
        currentUser={user}
        isAdmin={isAdmin}
        people={people}
        assignablePeople={assignablePeople}
        onWorkspaceMutated={refreshWorkspaceDirectory}
        onPushToast={pushToast}
      />
    );
  } else {
    pageContent = (
      <BoardPage
        user={user}
        isAdmin={isAdmin}
        filters={boardFilters}
        projects={projects}
        availableLabels={availableLabels}
        assignablePeople={assignablePeople}
        boardReloadToken={boardReloadToken}
        onUpdateFilters={updateBoardFilters}
        onResetFilters={resetBoardFilters}
        onOpenNewTask={() => setIsNewTaskOpen(true)}
        onWorkspaceMutated={refreshWorkspaceDirectory}
        onPushToast={pushToast}
      />
    );
  }

  return (
    <>
      <WorkspaceLayout
        user={user}
        pathname={pathname === '/projects' || pathname === '/people' ? pathname : '/'}
        currentView={boardFilters.view}
        currentProjectId={boardFilters.projectId}
        projects={projects}
        onNavigate={navigate}
        onSelectAllWork={handleSelectAllWork}
        onSelectMyTasks={handleSelectMyTasks}
        onSelectProject={handleSelectProject}
        onOpenNewTask={() => setIsNewTaskOpen(true)}
        onLogout={handleLogout}
        onChangePassword={() => setChanging(true)}
      >
        <React.Suspense fallback={<div className="m-6 h-48 animate-pulse rounded-xl bg-slate-100" role="status" aria-label="Loading workspace" />}>
        {pageContent}
      </React.Suspense>
      </WorkspaceLayout>

      {changing && user.passwordMode && <Modal isOpen onClose={() => setChanging(false)} title="Change password">
        <PasswordForm change />
      </Modal>}
      {isNewTaskOpen && <React.Suspense fallback={<span role="status">Loading task form…</span>}>
      <TaskCreateModal
        isOpen={isNewTaskOpen}
        projects={projects}
        assignablePeople={assignablePeople}
        defaultProjectId={boardFilters.projectId}
        defaultAssigneeId={boardFilters.view === BOARD_VIEWS.MINE ? user?.id : ''}
        onClose={() => setIsNewTaskOpen(false)}
        onCreated={async (task, wasNewlyCreated) => {
          await refreshWorkspaceDirectory();
          setBoardReloadToken((n) => n + 1);
          pushToast({
            tone: 'success',
            message: wasNewlyCreated
              ? `Created "${task.title}".`
              : `Recovered existing task "${task.title}" (duplicate prevented).`,
          });
        }}
      />
      </React.Suspense>}

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    ({ tone = 'info', title = null, message }) => {
      const id = `tst_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, title, message }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4500);
    },
    [dismissToast]
  );

  return (
    <SessionProvider
      onAuthRevoked={(err) => {
        pushToast({
          tone: 'error',
          title: 'Session ended',
          message: err.message || 'Please sign in again.',
        });
      }}
    >
      <WorkspaceShell
        toasts={toasts}
        pushToast={pushToast}
        dismissToast={dismissToast}
      />
    </SessionProvider>
  );
}
