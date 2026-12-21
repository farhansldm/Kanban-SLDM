-- Exists only for the duration of an atomic administrative batch.
CREATE TABLE admin_changes (
  actor TEXT NOT NULL, kind TEXT NOT NULL, target TEXT PRIMARY KEY, expected TEXT NOT NULL
);
CREATE TRIGGER validate_admin_change BEFORE INSERT ON admin_changes
BEGIN
  SELECT RAISE(ABORT, 'STALE_DIRECTORY') WHERE NOT EXISTS (
    SELECT 1 FROM people WHERE id=NEW.actor AND role='admin' AND status='active'
  );
  SELECT RAISE(ABORT, 'STALE_DIRECTORY') WHERE NEW.kind='people' AND NOT EXISTS (
    SELECT 1 FROM people WHERE id=NEW.target AND updated_at=NEW.expected
  );
  SELECT RAISE(ABORT, 'STALE_DIRECTORY') WHERE NEW.kind='projects' AND NOT EXISTS (
    SELECT 1 FROM projects WHERE id=NEW.target AND updated_at=NEW.expected
  );
END;

DROP TRIGGER trg_projects_restore_owner;
CREATE TRIGGER trg_projects_restore_owner BEFORE UPDATE OF archived_at ON projects
WHEN OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL
AND EXISTS (SELECT 1 FROM tasks t JOIN people p ON p.id=t.assignee_id
  WHERE t.project_id=OLD.id AND t.status!='done' AND p.status!='active')
AND NOT EXISTS (SELECT 1 FROM admin_changes WHERE target=OLD.id AND kind='projects')
BEGIN
  SELECT RAISE(ABORT, 'RESTORE_OWNER_INACTIVE');
END;

CREATE TRIGGER restore_unowned_work AFTER UPDATE OF archived_at ON projects
WHEN OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL
BEGIN
  INSERT INTO task_events (id,task_id,actor_id,event_type,old_assignee_id,new_assignee_id,task_version,created_at)
  SELECT 'evt_'||lower(hex(randomblob(16))),t.id,a.actor,'assignee_changed',t.assignee_id,NULL,t.version+1,NEW.updated_at
  FROM tasks t JOIN people p ON p.id=t.assignee_id JOIN admin_changes a ON a.target=t.project_id
  WHERE t.project_id=NEW.id AND t.status!='done' AND p.status!='active';
  INSERT INTO task_events (id,task_id,actor_id,event_type,old_status,new_status,task_version,created_at)
  SELECT 'evt_'||lower(hex(randomblob(16))),t.id,a.actor,'status_changed',t.status,'pending',t.version+1,NEW.updated_at
  FROM tasks t JOIN people p ON p.id=t.assignee_id JOIN admin_changes a ON a.target=t.project_id
  WHERE t.project_id=NEW.id AND t.status='in_progress' AND p.status!='active';
  UPDATE tasks SET assignee_id=NULL, status='pending', version=version+1, updated_at=NEW.updated_at,
    last_stage_change_at=CASE WHEN status='pending' THEN last_stage_change_at ELSE NEW.updated_at END
  WHERE project_id=NEW.id AND status!='done' AND assignee_id IN (SELECT id FROM people WHERE status!='active');
END;

CREATE TRIGGER project_unique_insert BEFORE INSERT ON projects
WHEN EXISTS (SELECT 1 FROM projects WHERE area=NEW.area AND trim(title)=trim(NEW.title) COLLATE NOCASE)
BEGIN
  SELECT RAISE(ABORT, 'PROJECT_NAME_TAKEN');
END;
CREATE TRIGGER project_unique_update BEFORE UPDATE OF title,area ON projects
WHEN (NEW.title!=OLD.title OR NEW.area!=OLD.area) AND EXISTS
  (SELECT 1 FROM projects WHERE id!=OLD.id AND area=NEW.area AND trim(title)=trim(NEW.title) COLLATE NOCASE)
BEGIN
  SELECT RAISE(ABORT, 'PROJECT_NAME_TAKEN');
END;
