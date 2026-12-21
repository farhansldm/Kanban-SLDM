-- ============================================================================
-- SLDM Kanban — Migration 0001: Core Relational Tables & Constraints
-- Compatible with Cloudflare D1 (SQLite 3.4x) and Node.js SQLite
-- ============================================================================

-- 1. People: Staff directory, pending email invitations, roles, and IdP binding
CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) BETWEEN 4 AND 64),
  email TEXT NOT NULL UNIQUE CHECK (
    email = lower(trim(email))
    AND length(email) BETWEEN 5 AND 254
    AND instr(email, '@') > 1
  ),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 120),
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'inactive')),
  provider_issuer TEXT,
  provider_subject TEXT,
  invited_by TEXT REFERENCES people(id) ON DELETE SET NULL,
  activated_at TEXT,
  deactivated_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (provider_issuer IS NULL AND provider_subject IS NULL)
    OR (provider_issuer IS NOT NULL AND provider_subject IS NOT NULL)
  ),
  UNIQUE (provider_issuer, provider_subject)
);

-- 2. Sessions: Server-side sessions storing ONLY opaque SHA-256 token digests
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) BETWEEN 8 AND 64),
  token_digest TEXT NOT NULL UNIQUE CHECK (length(token_digest) = 64),
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL CHECK (length(csrf_token) >= 32),
  user_agent TEXT,
  ip_address TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  revoked_at TEXT
);

-- 3. OAuth States: Short-lived server-validated OIDC state & PKCE verifiers
CREATE TABLE IF NOT EXISTS oauth_states (
  state_digest TEXT PRIMARY KEY CHECK (length(state_digest) = 64),
  code_verifier TEXT NOT NULL CHECK (length(code_verifier) BETWEEN 43 AND 128),
  return_to TEXT NOT NULL DEFAULT '/',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- 4. Projects: Scoped to one Work Area (Websites, Marketing, Internal)
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) BETWEEN 4 AND 64),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 140),
  area TEXT NOT NULL CHECK (area IN ('Websites', 'Marketing', 'Internal')),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
  created_by TEXT NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT
);

-- 5. Project Labels: Normalized platform & channel tags with unique pair rule
CREATE TABLE IF NOT EXISTS project_labels (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 50),
  created_at TEXT NOT NULL,
  PRIMARY KEY (project_id, label)
);

-- 6. Tasks: Shared board cards with single owner, 3 fixed stages & version lock
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) BETWEEN 8 AND 64),
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 8000),
  assignee_id TEXT REFERENCES people(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'done')),
  due_date TEXT CHECK (
    due_date IS NULL
    OR (
      length(due_date) = 10
      AND due_date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'
    )
  ),
  link TEXT CHECK (
    link IS NULL
    OR (
      length(link) <= 2048
      AND (link LIKE 'https://%' OR link LIKE 'http://%')
    )
  ),
  is_blocked INTEGER NOT NULL DEFAULT 0 CHECK (is_blocked IN (0, 1)),
  blocked_reason TEXT CHECK (blocked_reason IS NULL OR length(blocked_reason) <= 280),
  create_fingerprint TEXT NOT NULL CHECK (length(create_fingerprint) >= 16),
  created_by TEXT NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_stage_change_at TEXT NOT NULL,
  completed_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  -- Workflow Rule: In Progress requires an assignee
  CHECK (status != 'in_progress' OR assignee_id IS NOT NULL),
  -- Workflow Rule: Done sets completion time; other statuses clear completion time
  CHECK (
    (status = 'done' AND completed_at IS NOT NULL)
    OR (status != 'done' AND completed_at IS NULL)
  )
);

-- 7. Task Events: Compact audit trail of create, assignment, and status changes
-- Preserves user and project references even when accounts/projects go inactive.
CREATE TABLE IF NOT EXISTS task_events (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) BETWEEN 8 AND 64),
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (
    event_type IN ('created', 'status_changed', 'assignee_changed')
  ),
  old_status TEXT CHECK (
    old_status IS NULL OR old_status IN ('pending', 'in_progress', 'done')
  ),
  new_status TEXT CHECK (
    new_status IS NULL OR new_status IN ('pending', 'in_progress', 'done')
  ),
  old_assignee_id TEXT REFERENCES people(id) ON DELETE RESTRICT,
  new_assignee_id TEXT REFERENCES people(id) ON DELETE RESTRICT,
  task_version INTEGER NOT NULL CHECK (task_version >= 1),
  created_at TEXT NOT NULL
);
