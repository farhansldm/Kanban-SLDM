-- ============================================================================
-- SLDM Kanban — Migration 0002: Composite Board Indexes & Integrity Triggers
-- ============================================================================

-- People & Session lookup indexes
CREATE INDEX IF NOT EXISTS idx_people_status_role
  ON people (status, role, display_name);

CREATE INDEX IF NOT EXISTS idx_sessions_person_active
  ON sessions (person_id, revoked_at, expires_at);

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
  ON sessions (expires_at);

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires_at
  ON oauth_states (expires_at);

-- Project & Label filter indexes
CREATE INDEX IF NOT EXISTS idx_projects_archived_area
  ON projects (archived_at, area, title);

CREATE INDEX IF NOT EXISTS idx_project_labels_label
  ON project_labels (label, project_id);

-- Task board column sort & filter indexes
-- Matches deterministic sort rule: most recently moved cards first + stable ID tie-break
CREATE INDEX IF NOT EXISTS idx_tasks_board_column_sort
  ON tasks (status, last_stage_change_at DESC, id ASC);

CREATE INDEX IF NOT EXISTS idx_tasks_project_status_sort
  ON tasks (project_id, status, last_stage_change_at DESC, id ASC);

CREATE INDEX IF NOT EXISTS idx_tasks_assignee_status_sort
  ON tasks (assignee_id, status, last_stage_change_at DESC, id ASC);

CREATE INDEX IF NOT EXISTS idx_tasks_due_date
  ON tasks (due_date)
  WHERE due_date IS NOT NULL AND status != 'done';

-- Audit trail timeline index
CREATE INDEX IF NOT EXISTS idx_task_events_task_chronological
  ON task_events (task_id, created_at DESC, id DESC);

-- ============================================================================
-- Database Triggers for Atomic Server-Side Invariants
-- ============================================================================

-- 1. Guarantee at least one active Admin always remains (Blocks demotion or deactivation)
CREATE TRIGGER IF NOT EXISTS trg_people_protect_last_admin_update
BEFORE UPDATE ON people
FOR EACH ROW
WHEN OLD.role = 'admin'
  AND OLD.status = 'active'
  AND (NEW.role != 'admin' OR NEW.status != 'active')
  AND (
    SELECT COUNT(*)
    FROM people
    WHERE role = 'admin'
      AND status = 'active'
      AND id != OLD.id
  ) = 0
BEGIN
  SELECT RAISE(ABORT, 'LAST_ADMIN_PROTECTED: At least one active admin must remain in the workspace');
END;

-- 2. Block deletion of the last active Admin
CREATE TRIGGER IF NOT EXISTS trg_people_protect_last_admin_delete
BEFORE DELETE ON people
FOR EACH ROW
WHEN OLD.role = 'admin'
  AND OLD.status = 'active'
  AND (
    SELECT COUNT(*)
    FROM people
    WHERE role = 'admin'
      AND status = 'active'
      AND id != OLD.id
  ) = 0
BEGIN
  SELECT RAISE(ABORT, 'LAST_ADMIN_PROTECTED: Cannot delete the last active admin');
END;

-- 3. Block task creation inside archived projects (Simultaneous archive safety)
CREATE TRIGGER IF NOT EXISTS trg_tasks_guard_archived_project_insert
BEFORE INSERT ON tasks
FOR EACH ROW
WHEN (
  SELECT archived_at
  FROM projects
  WHERE id = NEW.project_id
) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'PROJECT_ARCHIVED: Cannot create tasks in an archived project');
END;

-- 4. Block task modification inside archived projects (Archived projects are strictly read-only)
CREATE TRIGGER IF NOT EXISTS trg_tasks_guard_archived_project_update
BEFORE UPDATE ON tasks
FOR EACH ROW
WHEN (
  SELECT archived_at
  FROM projects
  WHERE id = NEW.project_id
) IS NOT NULL
  OR (
    SELECT archived_at
    FROM projects
    WHERE id = OLD.project_id
  ) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'PROJECT_ARCHIVED: Archived projects are read-only until restored');
END;

-- 5. Require newly created tasks with an assignee to reference an active person
CREATE TRIGGER IF NOT EXISTS trg_tasks_guard_active_assignee_insert
BEFORE INSERT ON tasks
FOR EACH ROW
WHEN NEW.assignee_id IS NOT NULL
  AND COALESCE((SELECT status FROM people WHERE id = NEW.assignee_id), 'inactive') != 'active'
BEGIN
  SELECT RAISE(ABORT, 'ASSIGNEE_INACTIVE: Newly assigned teammate must have an active account');
END;

-- 6. On task update:
--    a) Any newly selected assignee must be active.
--    b) Any task in 'in_progress' must have an active assignee.
--    (Historical 'done' or 'pending' tasks retaining an already-deactivated owner remain readable/reopenable.)
CREATE TRIGGER IF NOT EXISTS trg_tasks_guard_active_assignee_update
BEFORE UPDATE ON tasks
FOR EACH ROW
WHEN (
  NEW.assignee_id IS NOT NULL
  AND (OLD.assignee_id IS NULL OR NEW.assignee_id != OLD.assignee_id)
  AND COALESCE((SELECT status FROM people WHERE id = NEW.assignee_id), 'inactive') != 'active'
)
OR (
  NEW.status = 'in_progress'
  AND (
    NEW.assignee_id IS NULL
    OR COALESCE((SELECT status FROM people WHERE id = NEW.assignee_id), 'inactive') != 'active'
  )
)
BEGIN
  SELECT RAISE(ABORT, 'ASSIGNEE_INACTIVE: In Progress tasks and new assignments require an active teammate');
END;
