CREATE TRIGGER IF NOT EXISTS trg_people_open_work
BEFORE UPDATE OF status ON people
WHEN NEW.status = 'inactive' AND OLD.status != 'inactive'
AND EXISTS (
  SELECT 1 FROM tasks t JOIN projects p ON p.id = t.project_id
  WHERE t.assignee_id = OLD.id AND t.status != 'done' AND p.archived_at IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'OPEN_WORK_CHANGED');
END;

CREATE TRIGGER IF NOT EXISTS trg_projects_restore_owner
BEFORE UPDATE OF archived_at ON projects
WHEN OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL
AND EXISTS (
  SELECT 1 FROM tasks t JOIN people pe ON pe.id = t.assignee_id
  WHERE t.project_id = OLD.id AND t.status = 'in_progress' AND pe.status != 'active'
)
BEGIN
  SELECT RAISE(ABORT, 'RESTORE_OWNER_INACTIVE');
END;

CREATE INDEX IF NOT EXISTS idx_project_labels_case_insensitive
  ON project_labels (project_id, label COLLATE NOCASE);
