-- Import once into an empty database using phpMyAdmin.
SET NAMES utf8mb4;
CREATE TABLE workspace (id INT PRIMARY KEY) ENGINE=InnoDB;
INSERT INTO workspace VALUES (1);
CREATE TABLE people (
 id VARCHAR(64) PRIMARY KEY, email VARCHAR(254) NOT NULL UNIQUE,
 displayName VARCHAR(120) NOT NULL, role VARCHAR(10) NOT NULL, status VARCHAR(10) NOT NULL,
 invitedBy VARCHAR(64), activatedAt VARCHAR(32), deactivatedAt VARCHAR(32),
 createdAt VARCHAR(32) NOT NULL, updatedAt VARCHAR(32) NOT NULL,
 verifier VARCHAR(255), codeHash CHAR(64), codeExpires BIGINT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE sessions (
 digest CHAR(64) PRIMARY KEY, personId VARCHAR(64) NOT NULL, csrf CHAR(64) NOT NULL,
 expires BIGINT NOT NULL, INDEX(expires), FOREIGN KEY(personId) REFERENCES people(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE attempts (
 bucket CHAR(64) PRIMARY KEY, hits INT NOT NULL, expires BIGINT NOT NULL, INDEX(expires)
) ENGINE=InnoDB;
CREATE TABLE projects (
 id VARCHAR(64) PRIMARY KEY, title VARCHAR(140) NOT NULL UNIQUE, area VARCHAR(20) NOT NULL,
 description TEXT NOT NULL, labels TEXT NOT NULL, createdBy VARCHAR(64) NOT NULL,
 createdAt VARCHAR(32) NOT NULL, updatedAt VARCHAR(32) NOT NULL, archivedAt VARCHAR(32),
 INDEX(archivedAt,area), FOREIGN KEY(createdBy) REFERENCES people(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE tasks (
 id VARCHAR(64) PRIMARY KEY, projectId VARCHAR(64) NOT NULL, title VARCHAR(200) NOT NULL,
 description TEXT NOT NULL, status VARCHAR(16) NOT NULL, assigneeId VARCHAR(64),
 dueDate DATE, link TEXT, isBlocked TINYINT NOT NULL, blockedReason VARCHAR(280),
 createdBy VARCHAR(64) NOT NULL, createdAt VARCHAR(32) NOT NULL, updatedAt VARCHAR(32) NOT NULL,
 lastStageChangeAt VARCHAR(32) NOT NULL, completedAt VARCHAR(32), version INT NOT NULL,
 fingerprint CHAR(64) NOT NULL,
 INDEX(status,lastStageChangeAt,id), INDEX(projectId,status), INDEX(assigneeId,status), INDEX(dueDate),
 FOREIGN KEY(assigneeId) REFERENCES people(id), FOREIGN KEY(createdBy) REFERENCES people(id),
 FOREIGN KEY(projectId) REFERENCES projects(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE task_events (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, taskId VARCHAR(64) NOT NULL,
 eventType VARCHAR(32) NOT NULL, taskVersion INT NOT NULL, createdAt VARCHAR(32) NOT NULL,
 actorId VARCHAR(64) NOT NULL, oldStatus VARCHAR(16), newStatus VARCHAR(16),
 oldAssigneeId VARCHAR(64), newAssigneeId VARCHAR(64),
 INDEX(taskId,id), FOREIGN KEY(taskId) REFERENCES tasks(id), FOREIGN KEY(actorId) REFERENCES people(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
