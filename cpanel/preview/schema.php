<?php
if (!defined('SLDM_PREVIEW')) exit;
return <<<'SQL'
CREATE TABLE workspace (id INT PRIMARY KEY);
INSERT INTO workspace VALUES (1);
CREATE TABLE people (
 id VARCHAR(64) PRIMARY KEY, email VARCHAR(254) COLLATE NOCASE NOT NULL UNIQUE,
 displayName VARCHAR(120) NOT NULL, role VARCHAR(10) NOT NULL, status VARCHAR(10) NOT NULL,
 invitedBy VARCHAR(64), activatedAt VARCHAR(32), deactivatedAt VARCHAR(32),
 createdAt VARCHAR(32) NOT NULL, updatedAt VARCHAR(32) NOT NULL,
 verifier VARCHAR(255), codeHash CHAR(64), codeExpires BIGINT
);
CREATE TABLE sessions (
 digest CHAR(64) PRIMARY KEY, personId VARCHAR(64) NOT NULL, csrf CHAR(64) NOT NULL,
 expires BIGINT NOT NULL, FOREIGN KEY(personId) REFERENCES people(id)
);
CREATE TABLE attempts (
 bucket CHAR(64) PRIMARY KEY, hits INT NOT NULL, expires BIGINT NOT NULL
);
CREATE TABLE projects (
 id VARCHAR(64) PRIMARY KEY, title VARCHAR(140) COLLATE NOCASE NOT NULL UNIQUE, area VARCHAR(20) NOT NULL,
 description TEXT NOT NULL, labels TEXT NOT NULL, createdBy VARCHAR(64) NOT NULL,
 createdAt VARCHAR(32) NOT NULL, updatedAt VARCHAR(32) NOT NULL, archivedAt VARCHAR(32),
 FOREIGN KEY(createdBy) REFERENCES people(id)
);
CREATE TABLE tasks (
 id VARCHAR(64) PRIMARY KEY, projectId VARCHAR(64) NOT NULL, title VARCHAR(200) NOT NULL,
 description TEXT NOT NULL, status VARCHAR(16) NOT NULL, assigneeId VARCHAR(64),
 dueDate DATE, link TEXT, isBlocked TINYINT NOT NULL, blockedReason VARCHAR(280),
 createdBy VARCHAR(64) NOT NULL, createdAt VARCHAR(32) NOT NULL, updatedAt VARCHAR(32) NOT NULL,
 lastStageChangeAt VARCHAR(32) NOT NULL, completedAt VARCHAR(32), version INT NOT NULL,
 fingerprint CHAR(64) NOT NULL,

 FOREIGN KEY(assigneeId) REFERENCES people(id), FOREIGN KEY(createdBy) REFERENCES people(id),
 FOREIGN KEY(projectId) REFERENCES projects(id)
);
CREATE TABLE task_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT, taskId VARCHAR(64) NOT NULL,
 eventType VARCHAR(32) NOT NULL, taskVersion INT NOT NULL, createdAt VARCHAR(32) NOT NULL,
 actorId VARCHAR(64) NOT NULL, oldStatus VARCHAR(16), newStatus VARCHAR(16),
 oldAssigneeId VARCHAR(64), newAssigneeId VARCHAR(64),
 FOREIGN KEY(taskId) REFERENCES tasks(id), FOREIGN KEY(actorId) REFERENCES people(id)
);
CREATE INDEX idx_sessions_expires ON sessions(expires);
CREATE INDEX idx_attempts_expires ON attempts(expires);
CREATE INDEX idx_projects_archivedAt_area ON projects(archivedAt,area);
CREATE INDEX idx_tasks_status_lastStageChangeAt_id ON tasks(status,lastStageChangeAt,id);
CREATE INDEX idx_tasks_projectId_status ON tasks(projectId,status);
CREATE INDEX idx_tasks_assigneeId_status ON tasks(assigneeId,status);
CREATE INDEX idx_tasks_dueDate ON tasks(dueDate);
CREATE INDEX idx_task_events_taskId_id ON task_events(taskId,id);
SQL;
