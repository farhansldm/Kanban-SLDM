import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BOARD_VIEWS, TASK_STATUS } from '../../shared/constants.js';
import { projectsApi, tasksApi } from '../lib/api-client.js';
import { useBoardState } from '../hooks/useBoardState.js';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts.js';
import { ArchivedBanner } from '../components/layout/ArchivedBanner.jsx';
import { AssignToStartModal } from '../components/board/AssignToStartModal.jsx';
import { FilterBar } from '../components/board/FilterBar.jsx';
import { KanbanBoard } from '../components/board/KanbanBoard.jsx';
const TaskDetailSheet = React.lazy(() => import('../components/tasks/TaskDetailSheet.jsx')
  .then(module => ({ default: module.TaskDetailSheet })));

export function BoardPage({
  user,
  isAdmin,
  filters,
  projects,
  availableLabels,
  assignablePeople,
  boardReloadToken,
  onUpdateFilters,
  onResetFilters,
  onOpenNewTask,
  onWorkspaceMutated,
  onPushToast,
}) {
  const searchInputRef = useRef(null);
  const lastReload = useRef(boardReloadToken);
  const [movingTaskId, setMovingTaskId] = useState(null);
  const [assignPromptTask, setAssignPromptTask] = useState(null);
  const [assignPromptError, setAssignPromptError] = useState(null);
  const [isAssignSubmitting, setIsAssignSubmitting] = useState(false);
  const [isRestoringProject, setIsRestoringProject] = useState(false);

  const {
    columns,
    totalMatchingCards,
    activeProject,
    triageSummary,
    isLoading,
    isRefreshing,
    loadingMoreStatus,
    error,
    refreshBoard,
    loadMoreForColumn,
  } = useBoardState(filters);

  // Refresh board whenever parent triggers a card creation reload token
  useEffect(() => {
    if (boardReloadToken !== lastReload.current) {
      lastReload.current = boardReloadToken;
      refreshBoard();
    }
  }, [boardReloadToken, refreshBoard]);

  useKeyboardShortcuts({
    enabled: !filters.taskId && !assignPromptTask,
    onNewTask: () => {
      if (!activeProject?.isArchived) {
        onOpenNewTask();
      }
    },
    onFocusSearch: () => {
      searchInputRef.current?.focus();
    },
    onToggleMyTasks: () => {
      onUpdateFilters({
        view: filters.view === BOARD_VIEWS.MINE ? BOARD_VIEWS.ALL : BOARD_VIEWS.MINE,
        assigneeId: '',
      });
    },
    onRefresh: refreshBoard,
  });

  const executeStatusMove = useCallback(
    async (task, nextStatus, explicitAssigneeId = undefined) => {
      setMovingTaskId(task.id);
      try {
        const patch = {
          version: task.version,
          status: nextStatus,
          ...(explicitAssigneeId !== undefined ? { assigneeId: explicitAssigneeId } : {}),
        };
        await tasksApi.update(task.id, patch);
        await Promise.all([refreshBoard(), onWorkspaceMutated()]);
      } catch (err) {
        onPushToast({
          tone: 'error',
          title: 'Could not move card',
          message: err.message || 'Refresh the board and try again.',
        });
        await refreshBoard();
      } finally {
        setMovingTaskId(null);
      }
    },
    [refreshBoard, onWorkspaceMutated, onPushToast]
  );

  /**
   * Blueprint Section 2 rule:
   * "If a move into In Progress needs an assignee, ask for one in the same action."
   */
  const handleRequestStatusMove = useCallback(
    (task, nextStatus) => {
      if (
        nextStatus === TASK_STATUS.IN_PROGRESS &&
        (!task.assigneeId || task.assignee?.isInactive)
      ) {
        setAssignPromptError(null);
        setAssignPromptTask(task);
        return;
      }
      executeStatusMove(task, nextStatus);
    },
    [executeStatusMove]
  );

  const handleConfirmAssignAndStart = async (task, selectedAssigneeId) => {
    setIsAssignSubmitting(true);
    setAssignPromptError(null);
    try {
      await tasksApi.update(task.id, {
        version: task.version,
        status: TASK_STATUS.IN_PROGRESS,
        assigneeId: selectedAssigneeId,
      });
      setAssignPromptTask(null);
      await Promise.all([refreshBoard(), onWorkspaceMutated()]);
      onPushToast({
        tone: 'success',
        message: 'Assigned owner and moved card to In Progress.',
      });
    } catch (err) {
      setAssignPromptError(err.message || 'Unable to assign and start task.');
      await refreshBoard();
    } finally {
      setIsAssignSubmitting(false);
    }
  };

  const handleRestoreArchivedProject = async (project) => {
    setIsRestoringProject(true);
    try {
      await projectsApi.update(project.id, { archived: false });
      await Promise.all([refreshBoard(), onWorkspaceMutated()]);
      onPushToast({
        tone: 'success',
        message: `Restored "${project.title}". Tasks are editable again.`,
      });
    } catch (err) {
      onPushToast({
        tone: 'error',
        title: 'Restore failed',
        message: err.message,
      });
    } finally {
      setIsRestoringProject(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <ArchivedBanner
        project={activeProject}
        isAdmin={isAdmin}
        isRestoring={isRestoringProject}
        onRestore={handleRestoreArchivedProject}
      />

      <FilterBar
        filters={filters}
        activeProject={activeProject}
        projects={projects}
        availableLabels={availableLabels}
        assignablePeople={assignablePeople}
        triageSummary={triageSummary}
        isRefreshing={isRefreshing}
        searchInputRef={searchInputRef}
        onUpdateFilters={onUpdateFilters}
        onResetFilters={onResetFilters}
        onRefresh={refreshBoard}
        onOpenNewTask={onOpenNewTask}
      />

      <KanbanBoard
        columns={columns}
        totalMatchingCards={totalMatchingCards}
        filters={filters}
        activeProject={activeProject}
        isLoading={isLoading}
        error={error}
        movingTaskId={movingTaskId}
        loadingMoreStatus={loadingMoreStatus}
        onOpenTask={(taskId) => onUpdateFilters({ taskId })}
        onMoveStatus={handleRequestStatusMove}
        onFilterByLabel={(lbl) =>
          onUpdateFilters({
            label: filters.label.toLowerCase() === lbl.toLowerCase() ? '' : lbl,
          })
        }
        onLoadMore={loadMoreForColumn}
        onResetFilters={onResetFilters}
        onRetryLoad={refreshBoard}
        onOpenNewTask={onOpenNewTask}
      />

      {/* Prompt for Assignee when moving an unassigned task into In Progress */}
      <AssignToStartModal
        task={assignPromptTask}
        assignablePeople={assignablePeople}
        currentUserId={user?.id}
        isSubmitting={isAssignSubmitting}
        error={assignPromptError}
        onCancel={() => setAssignPromptTask(null)}
        onConfirmAssignAndStart={handleConfirmAssignAndStart}
      />

      {/* Deep-Linkable Task Detail Drawer (`?task=tsk_...`) */}
      {filters.taskId && <TaskDetailSheet key={filters.taskId}
        taskId={filters.taskId || null}
        assignablePeople={assignablePeople}
        onClose={() => onUpdateFilters({ taskId: '' })}
        onTaskUpdated={async () => {
          await Promise.all([refreshBoard(), onWorkspaceMutated()]);
          onPushToast({
            tone: 'success',
            message: 'Task saved.',
          });
        }}
      />}
    </div>
  );
}
